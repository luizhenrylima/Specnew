"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { posicaoInicial, type Posicao } from "@/lib/posicionamento";
import { esticar } from "@/lib/esticar";
import { EIXOS, cmDe } from "@/lib/medidas";
import type { OpcaoMedida } from "@/lib/tipos";
import { useConfigurador, type AcabamentoVisual } from "./Configurador";
import { MAX_UNIDADES, useComposicao } from "./Composicao";
import { EVENTO_3D_PRONTO } from "./TelaCarregamento";

type Props = {
  url: string;
  // Medidas reais em mm, usadas nas cotas. Se ausentes, usa a caixa do modelo.
  medidasMm?: { largura?: number | null; profundidade?: number | null; altura?: number | null };
};

// base: geometria do GLB; geo: a que está em uso (a base ou a esticada para outra medida); geoReal: geo com UV em metros.
type Malha = { malha: THREE.Mesh; original: THREE.Material; base: THREE.BufferGeometry; geo: THREE.BufferGeometry; geoReal?: THREE.BufferGeometry };
// raiz: centro do produto no piso (posição e giro mexem nela). malhas: material original do GLB -> malhas que o usam.
// tam: tamanho atual (muda ao esticar); tamBase: o do GLB; medida: rótulo da medida aplicada ("" = a do modelo).
type Modelo = { raiz: THREE.Group; malhas: Map<string, Malha[]>; tam: THREE.Vector3; tamBase: THREE.Vector3; medida: string };
type Extra = Modelo & { uid: string; slug: string; aro: THREE.LineLoop };
type Palco = {
  cena: THREE.Scene; camera: THREE.PerspectiveCamera; controles: OrbitControls; dom: HTMLElement;
  principal: Modelo; extras: Map<string, Extra>; pedidos: Set<string>;
  caixa: () => THREE.Box3; ajustar: () => void; enquadrar: (manterDirecao?: boolean) => void;
  redimensionado: (escolha: OpcaoMedida | null) => void;
};
type Mm = { largura?: number | null; profundidade?: number | null; altura?: number | null };

const fmt = (mm: number) => `${(mm / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} cm`;

// Alguns modelos vêm com a largura no sentido da profundidade (girados 90°): compara com as medidas cadastradas.
const larguraEmZ = (tam: THREE.Vector3, L: number, P: number) => {
  const x = tam.x * 1000, z = tam.z * 1000;
  return Math.abs(x - P) + Math.abs(z - L) < 0.5 * (Math.abs(x - L) + Math.abs(z - P));
};

// Medidas de referência do modelo (cadastro; sem cadastro, a caixa do GLB), em mm, já no sentido dos eixos x, y, z.
function medidasDoModelo(tamBase: THREE.Vector3, base: Mm | undefined) {
  const L = base?.largura ?? tamBase.x * 1000, P = base?.profundidade ?? tamBase.z * 1000, A = base?.altura ?? tamBase.y * 1000;
  return { L, P, A, troca: larguraEmZ(tamBase, L, P) };
}

// Quanto o modelo cresce (em metros, por eixo) para chegar à medida escolhida. null = fica como está.
function deltaDaMedida(tamBase: THREE.Vector3, base: Mm | undefined, escolha: OpcaoMedida | null) {
  if (!escolha) return null;
  const { L, P, A, troca } = medidasDoModelo(tamBase, base);
  const dL = ((escolha.largura ?? L) - L) / 1000, dP = ((escolha.profundidade ?? P) - P) / 1000, dA = ((escolha.altura ?? A) - A) / 1000;
  return new THREE.Vector3(troca ? dP : dL, dA, troca ? dL : dP);
}

// Põe o modelo em outra medida (delta em metros) ou volta à do GLB (delta nulo). Os acabamentos são refeitos depois.
function redimensionar(m: Modelo, delta: THREE.Vector3 | null) {
  const lista = [...m.malhas.values()].flat();
  for (const it of lista) {
    if (it.geo !== it.base) it.geo.dispose();
    it.geoReal?.dispose();
    it.geoReal = undefined;
    it.geo = it.base;
  }
  if (delta && delta.lengthSq() > 1e-8) {
    const novas = esticar(lista.map((it) => ({ malha: it.malha, base: it.base })), m.raiz, delta);
    lista.forEach((it, i) => (it.geo = novas[i]));
  }
  for (const it of lista) it.malha.geometry = it.geo;
  m.tam = delta ? m.tamBase.clone().add(delta) : m.tamBase.clone();
}

// Coordenadas de textura em metros, por projeção de caixa (cada face usa o plano do seu eixo dominante).
// Assim a textura do acabamento sai no tamanho real, independente do UV original do modelo.
function geometriaComUvReal(geo: THREE.BufferGeometry, escala: THREE.Vector3) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const pos = g.getAttribute("position");
  const uv = new Float32Array(pos.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  // Nas faces horizontais (tampos, prateleiras) o veio corre no sentido do comprimento da peça, como na lâmina real.
  g.computeBoundingBox();
  const tam = g.boundingBox!.getSize(new THREE.Vector3()).multiply(escala);
  const veioEmX = tam.x >= tam.z;
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i).multiply(escala);
    b.fromBufferAttribute(pos, i + 1).multiply(escala);
    c.fromBufferAttribute(pos, i + 2).multiply(escala);
    n.subVectors(b, a).cross(c.clone().sub(a));
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    [a, b, c].forEach((p, k) => {
      // o veio da imagem é vertical (eixo v): nas faces horizontais, v vai no comprimento; nas verticais, na altura
      const [u, v] = ay >= ax && ay >= az ? (veioEmX ? [p.z, p.x] : [p.x, p.z]) : ax >= az ? [p.z, p.y] : [p.x, p.y];
      uv[(i + k) * 2] = u;
      uv[(i + k) * 2 + 1] = v;
    });
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// Apoia o produto no piso, centralizado dentro da raiz, e separa as malhas por material.
function montarModelo(obj: THREE.Object3D): Modelo {
  const malhas = new Map<string, Malha[]>();
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = true; m.receiveShadow = true;
    const mat = m.material as THREE.Material;
    const lista = malhas.get(mat.name) ?? [];
    lista.push({ malha: m, original: mat, base: m.geometry, geo: m.geometry });
    malhas.set(mat.name, lista);
  });
  const box = new THREE.Box3().setFromObject(obj);
  const centro = box.getCenter(new THREE.Vector3());
  obj.position.sub(new THREE.Vector3(centro.x, box.min.y, centro.z));
  const raiz = new THREE.Group();
  raiz.add(obj);
  const tam = box.getSize(new THREE.Vector3());
  return { raiz, malhas, tam, tamBase: tam.clone(), medida: "" };
}

// Contorno no piso do item selecionado.
const pontosContorno = (tam: THREE.Vector3) => {
  const x = tam.x / 2 + 0.03, z = tam.z / 2 + 0.03, y = 0.004;
  return new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-x, y, -z), new THREE.Vector3(x, y, -z), new THREE.Vector3(x, y, z), new THREE.Vector3(-x, y, z),
  ]);
};
function contorno(tam: THREE.Vector3) {
  const aro = new THREE.LineLoop(pontosContorno(tam), new THREE.LineBasicMaterial({ color: 0xb5764f }));
  aro.visible = false;
  aro.raycast = () => {};
  return aro;
}

const posicao = (m: Modelo): Posicao => ({
  x: m.raiz.position.x, z: m.raiz.position.z, giro: ((Math.round(THREE.MathUtils.radToDeg(m.raiz.rotation.y)) % 360) + 360) % 360,
});

export default function Visualizador3D({ url, medidasMm }: Props) {
  const caixaRef = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<"carregando" | "pronto" | "erro">("carregando");
  const [cotas, setCotas] = useState(true);
  const cotasRef = useRef<THREE.Group | null>(null);
  const mostrarCotasRef = useRef(true);
  const palcoRef = useRef<Palco | null>(null);
  const config = useConfigurador();
  const comp = useComposicao();
  const compRef = useRef(comp);
  compRef.current = comp;
  const cacheRef = useRef(new Map<string, THREE.MeshPhysicalMaterial>());
  const glbRef = useRef(new Map<string, Promise<THREE.Group>>());
  const texLoader = useRef(new THREE.TextureLoader());
  // muda quando um item combinado entra na cena: refaz os acabamentos e o contorno
  const [versao, setVersao] = useState(0);
  const [carregandoItens, setCarregandoItens] = useState<string[]>([]);
  const [falhou, setFalhou] = useState<string | null>(null);

  useEffect(() => {
    const caixa = caixaRef.current;
    if (!caixa) return;
    let w = caixa.clientWidth, h = caixa.clientHeight;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    // "Neutral" (Khronos PBR Neutral) preserva a cor real do produto; o ACES escurecia e desbotava os acabamentos
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    caixa.appendChild(renderer.domElement);

    const rotulos = new CSS2DRenderer();
    rotulos.setSize(w, h);
    Object.assign(rotulos.domElement.style, { position: "absolute", inset: "0", pointerEvents: "none" });
    caixa.appendChild(rotulos.domElement);

    const cena = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    cena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const camera = new THREE.PerspectiveCamera(35, w / h, 0.01, 1000);
    const controles = new OrbitControls(camera, renderer.domElement);
    controles.enableDamping = true;
    controles.maxPolarAngle = Math.PI / 2 - 0.02; // não deixa a câmera passar para baixo do piso

    const luz = new THREE.DirectionalLight(0xffffff, 1.6);
    luz.castShadow = true;
    luz.shadow.mapSize.set(2048, 2048);
    cena.add(luz, luz.target, new THREE.HemisphereLight(0xffffff, 0xb0b0b0, 0.6));

    let raf = 0;
    let vivo = true;

    new GLTFLoader().load(
      url,
      (gltf) => {
        if (!vivo) return;
        const principal = montarModelo(gltf.scene);
        cena.add(principal.raiz);
        const extras = new Map<string, Extra>();
        let box = new THREE.Box3().setFromObject(principal.raiz);
        const raio = principal.tam.length() / 2;

        // Caixa de tudo que está na cena (produto da página e itens combinados).
        const caixaTotal = () => {
          const b = box.clone();
          for (const e of extras.values()) b.union(new THREE.Box3().setFromObject(e.raiz));
          return b;
        };

        // Piso que só recebe sombra.
        const piso = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.18 }));
        piso.rotation.x = -Math.PI / 2;
        piso.receiveShadow = true;
        cena.add(piso);

        // Luz, sombra e piso acompanham o tamanho do conjunto.
        const ajustar = () => {
          const b = caixaTotal(), c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2;
          piso.scale.set(r * 8, r * 8, 1);
          piso.position.set(c.x, 0, c.z);
          luz.target.position.set(c.x, 0, c.z);
          luz.position.set(c.x + r * 1.5, r * 3, c.z + r * 2);
          const s = luz.shadow.camera as THREE.OrthographicCamera;
          s.left = s.bottom = -r * 1.5; s.right = s.top = r * 1.5; s.near = 0.01; s.far = r * 10;
          s.updateProjectionMatrix();
          controles.maxDistance = r * 6;
        };
        ajustar();

        // Cotas: largura, profundidade e altura, com a medida escolhida (ou a do cadastro).
        const mat = new THREE.LineBasicMaterial({ color: 0x3a3a3c, transparent: true, opacity: 0.55 });
        const desenharCotas = (escolha: OpcaoMedida | null) => {
          const antigo = cotasRef.current;
          if (antigo) {
            cena.remove(antigo);
            antigo.traverse((o) => {
              if (o instanceof CSS2DObject) o.element.remove();
              else if (o instanceof THREE.Line) o.geometry.dispose();
            });
          }
          const ref = medidasDoModelo(principal.tamBase, medidasMm);
          const L = escolha?.largura ?? ref.L, P = escolha?.profundidade ?? ref.P, A = escolha?.altura ?? ref.A;
          const g = new THREE.Group();
          g.visible = mostrarCotasRef.current;
          const off = raio * 0.08;
          const linha = (a: THREE.Vector3, b: THREE.Vector3, texto: string) => {
            g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), mat));
            const el = document.createElement("div");
            el.textContent = texto;
            el.className = "rounded-full bg-white px-2.5 py-1 text-[11px] font-medium tracking-wide text-[#3a3a3c] shadow-[0_1px_6px_rgba(0,0,0,0.08)]";
            const r = new CSS2DObject(el);
            r.position.copy(a.clone().add(b).multiplyScalar(0.5));
            g.add(r);
          };
          const { min, max } = box;
          linha(new THREE.Vector3(min.x, 0, max.z + off), new THREE.Vector3(max.x, 0, max.z + off), fmt(ref.troca ? P : L));
          linha(new THREE.Vector3(max.x + off, 0, min.z), new THREE.Vector3(max.x + off, 0, max.z), fmt(ref.troca ? L : P));
          linha(new THREE.Vector3(max.x + off, 0, max.z + off), new THREE.Vector3(max.x + off, max.y, max.z + off), fmt(A));
          cena.add(g);
          cotasRef.current = g;
        };
        desenharCotas(null);

        const enquadrar = (manterDirecao = false) => {
          const b = caixaTotal(), t = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
          const r = t.length() / 2;
          const dist = r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.1;
          const dir = manterDirecao
            ? camera.position.clone().sub(controles.target).normalize()
            : new THREE.Vector3(0.9, 0.6, 1.3).normalize();
          controles.target.set(c.x, t.y * 0.4, c.z);
          camera.position.copy(controles.target).addScaledVector(dir, dist);
          camera.near = raio / 100; camera.far = r * 100;
          camera.updateProjectionMatrix();
          controles.minDistance = raio * 0.6;
          controles.maxDistance = r * 6;
          controles.update();
        };
        enquadrar();
        // depois de esticar o produto da página: nova caixa, cotas, sombra e enquadramento
        const redimensionado = (escolha: OpcaoMedida | null) => {
          box = new THREE.Box3().setFromObject(principal.raiz);
          desenharCotas(escolha);
          ajustar();
          enquadrar(true);
        };
        palcoRef.current = { cena, camera, controles, dom: renderer.domElement, principal, extras, pedidos: new Set(), caixa: caixaTotal, ajustar, enquadrar, redimensionado };
        setEstado("pronto");
        // espera o primeiro quadro desenhado antes de tirar a tela de carregamento
        requestAnimationFrame(() => requestAnimationFrame(() => window.dispatchEvent(new Event(EVENTO_3D_PRONTO))));
      },
      undefined,
      () => {
        if (!vivo) return;
        setEstado("erro");
        window.dispatchEvent(new Event(EVENTO_3D_PRONTO));
      },
    );

    // Arrastar um item combinado sobre o piso. O ouvinte fica na caixa, em captura, para rodar antes do giro da câmera.
    const raio3d = new THREE.Raycaster(), mouse = new THREE.Vector2(), ponto = new THREE.Vector3();
    let arraste: { extra: Extra; plano: THREE.Plane; folga: THREE.Vector3; moveu: boolean } | null = null;
    const apontar = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raio3d.setFromCamera(mouse, camera);
    };
    const descer = (e: PointerEvent) => {
      const palco = palcoRef.current, c = compRef.current;
      if (!palco || !c || !palco.extras.size || !e.isPrimary || e.button !== 0) return;
      apontar(e);
      const lista = [...palco.extras.values()];
      const alvo = raio3d.intersectObjects([palco.principal.raiz, ...lista.map((x) => x.raiz)], true)[0];
      if (!alvo) return;
      const extra = lista.find((x) => { let o: THREE.Object3D | null = alvo.object; while (o && o !== x.raiz) o = o.parent; return !!o; });
      if (!extra) return;
      controles.enabled = false;
      // plano na altura do ponto tocado: o item acompanha o dedo sem pular
      const plano = new THREE.Plane(new THREE.Vector3(0, 1, 0), -alvo.point.y);
      arraste = { extra, plano, folga: extra.raiz.position.clone().sub(alvo.point).setY(0), moveu: false };
      c.selecionar(extra.uid);
      c.mostrar(extra.slug);
    };
    const mover = (e: PointerEvent) => {
      if (!arraste || !e.isPrimary) return;
      apontar(e);
      if (!raio3d.ray.intersectPlane(arraste.plano, ponto)) return;
      const limite = Math.max(6, (palcoRef.current?.principal.tam.length() ?? 0) * 3); // não deixa sumir no horizonte
      arraste.extra.raiz.position.x = THREE.MathUtils.clamp(ponto.x + arraste.folga.x, -limite, limite);
      arraste.extra.raiz.position.z = THREE.MathUtils.clamp(ponto.z + arraste.folga.z, -limite, limite);
      arraste.moveu = true;
    };
    const soltar = () => {
      if (!arraste) return;
      controles.enabled = true;
      if (arraste.moveu) {
        compRef.current?.posicionar(arraste.extra.uid, posicao(arraste.extra));
        palcoRef.current?.ajustar();
      }
      arraste = null;
    };
    caixa.addEventListener("pointerdown", descer, true);
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", soltar);

    const loop = () => {
      raf = requestAnimationFrame(loop);
      controles.update();
      renderer.render(cena, camera);
      rotulos.render(cena, camera);
    };
    loop();

    const ro = new ResizeObserver(() => {
      w = caixa.clientWidth; h = caixa.clientHeight;
      camera.aspect = w / h; camera.updateProjectionMatrix();
      renderer.setSize(w, h); rotulos.setSize(w, h);
    });
    ro.observe(caixa);

    return () => {
      vivo = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      caixa.removeEventListener("pointerdown", descer, true);
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("pointercancel", soltar);
      palcoRef.current = null;
      controles.dispose();
      pmrem.dispose();
      renderer.dispose();
      caixa.replaceChildren();
    };
  }, [url, medidasMm?.largura, medidasMm?.profundidade, medidasMm?.altura]);

  useEffect(() => {
    mostrarCotasRef.current = cotas;
    if (cotasRef.current) cotasRef.current.visible = cotas;
  }, [cotas, estado]);

  // Outra medida da tabela: estica o produto da página e os itens combinados (cada um com a medida escolhida no seu painel).
  const medidaPrincipal = config?.medida ?? null;
  const medidasExtras = comp?.medidas;
  const produtosRef = useRef(comp?.produtos);
  produtosRef.current = comp?.produtos;
  useEffect(() => {
    const palco = palcoRef.current;
    if (estado !== "pronto" || !palco) return;
    let mudou = false;
    const p = palco.principal;
    if (p.medida !== (medidaPrincipal?.rotulo ?? "")) {
      p.medida = medidaPrincipal?.rotulo ?? "";
      redimensionar(p, deltaDaMedida(p.tamBase, medidasMm, medidaPrincipal));
      palco.redimensionado(medidaPrincipal);
      mudou = true;
    }
    for (const e of palco.extras.values()) {
      const escolha = medidasExtras?.[e.slug] ?? null;
      if (e.medida === (escolha?.rotulo ?? "")) continue;
      e.medida = escolha?.rotulo ?? "";
      redimensionar(e, deltaDaMedida(e.tamBase, produtosRef.current?.[e.slug]?.medidasMm, escolha));
      e.aro.geometry.dispose();
      e.aro.geometry = pontosContorno(e.tam);
      palco.ajustar();
      mudou = true;
    }
    // os acabamentos são refeitos sobre a geometria nova
    if (mudou) setVersao((v) => v + 1);
  }, [medidaPrincipal, medidasExtras, estado, versao, medidasMm]);

  // Modelos repetidos (ex.: seis cadeiras iguais) são baixados uma vez só; cada cópia divide geometria e texturas.
  const carregarGlb = useCallback((u: string) => {
    let p = glbRef.current.get(u);
    if (!p) {
      p = new GLTFLoader().loadAsync(u).then((g) => g.scene);
      p.catch(() => glbRef.current.delete(u)); // falhou: tenta de novo na próxima vez
      glbRef.current.set(u, p);
    }
    return p;
  }, []);

  // Põe, tira e reposiciona os itens combinados conforme a composição.
  const unidades = comp?.unidades;
  const produtos = comp?.produtos;
  useEffect(() => {
    const palco = palcoRef.current;
    if (estado !== "pronto" || !palco || !unidades || !produtos) return;
    let mudou = false;
    for (const [uid, e] of palco.extras) {
      if (unidades.some((u) => u.uid === uid && u.slug === e.slug)) continue;
      palco.cena.remove(e.raiz);
      palco.extras.delete(uid);
      mudou = true;
    }
    for (const u of unidades) {
      const e = palco.extras.get(u.uid);
      if (e) {
        if (u.pos) {
          e.raiz.position.set(u.pos.x, 0, u.pos.z);
          e.raiz.rotation.y = THREE.MathUtils.degToRad(u.pos.giro);
        }
        continue;
      }
      const produto = produtos[u.slug], chave = `${u.uid}:${u.slug}`;
      if (!produto?.glb || palco.pedidos.has(chave)) continue;
      palco.pedidos.add(chave);
      setCarregandoItens((l) => [...l, chave]);
      setFalhou(null);
      carregarGlb(produto.glb)
        .then((original) => {
          // pode ter sido removido, trocado ou a página fechada enquanto baixava
          const atual = compRef.current?.unidades.find((x) => x.uid === u.uid && x.slug === u.slug);
          if (palcoRef.current !== palco || !atual) return;
          const m = montarModelo(original.clone(true));
          const aro = contorno(m.tam);
          m.raiz.add(aro);
          const pos = atual.pos ?? posicaoInicial(
            { categoria: compRef.current!.principal.categoria, x: palco.principal.tam.x, z: palco.principal.tam.z },
            { categoria: produto.categoria, x: m.tam.x, z: m.tam.z },
            [...palco.extras.values()].map(posicao),
            palco.caixa().max.x,
          );
          m.raiz.position.set(pos.x, 0, pos.z);
          m.raiz.rotation.y = THREE.MathUtils.degToRad(pos.giro);
          palco.cena.add(m.raiz);
          palco.extras.set(u.uid, { ...m, aro, uid: u.uid, slug: u.slug });
          palco.ajustar();
          if (!atual.pos) {
            palco.enquadrar(true);
            compRef.current!.posicionar(u.uid, pos);
          }
          setVersao((v) => v + 1);
        })
        .catch(() => {
          if (palcoRef.current !== palco) return;
          setFalhou(produto.nome);
          compRef.current?.remover(u.uid);
        })
        .finally(() => {
          palco.pedidos.delete(chave);
          setCarregandoItens((l) => l.filter((x) => x !== chave));
        });
    }
    if (mudou) palco.ajustar();
  }, [unidades, produtos, estado, carregarGlb]);

  const selecionada = comp?.selecionada ?? null;
  useEffect(() => {
    for (const e of palcoRef.current?.extras.values() ?? []) e.aro.visible = e.uid === selecionada;
  }, [selecionada, versao, estado, unidades]);

  // Aplica os acabamentos escolhidos: troca o material das malhas de cada parte; sem escolha, volta ao original.
  const porMaterial = config?.porMaterial;
  const materiais = comp?.materiais;
  useEffect(() => {
    const palco = palcoRef.current;
    if (estado !== "pronto" || !palco) return;
    const material = (a: AcabamentoVisual) => {
      const chave = a.id + (a.verniz ? ":v" : "") + a.rugosidade;
      let m = cacheRef.current.get(chave);
      if (m) return m;
      m = new THREE.MeshPhysicalMaterial({
        color: a.textura ? 0xffffff : new THREE.Color(a.cor ?? "#cccccc"),
        roughness: a.rugosidade, metalness: a.metalico,
        clearcoat: a.verniz ? 1 : 0, clearcoatRoughness: 0.08,
        side: THREE.DoubleSide,
      });
      if (a.textura) {
        // Madeira e pedra: a foto da amostra mostra 20–30 cm; repetida num tampo de 3 m vira um xadrez. Cada repetição
        // passa a cobrir no mínimo o tamanho de uma folha de lâmina / chapa de pedra, mantendo a proporção da imagem.
        let w = (a.larguraCm ?? 30) / 100, h = (a.alturaCm ?? a.larguraCm ?? 30) / 100;
        if (a.escalaMinimaCm) {
          const f = Math.max(1, a.escalaMinimaCm / 100 / Math.max(w, h));
          w *= f; h *= f;
        }
        // Texturas tratadas (com mapa de relevo) já emendam: repetição normal. As antigas usam repetição espelhada,
        // que esconde a costura das fotos de amostra.
        const repeticao = a.normal ? THREE.RepeatWrapping : THREE.MirroredRepeatWrapping;
        const preparar = (t: THREE.Texture) => {
          t.wrapS = t.wrapT = repeticao;
          t.anisotropy = 16;
          t.repeat.set(1 / w, 1 / h);
          return t;
        };
        const t = preparar(texLoader.current.load(a.textura, () => { m!.needsUpdate = true; }));
        t.colorSpace = THREE.SRGBColorSpace;
        m.map = t;
        if (a.normal) {
          m.normalMap = preparar(texLoader.current.load(a.normal, () => { m!.needsUpdate = true; }));
          // relevo discreto: veio e poros aparecem com a luz, sem parecer entalhado
          m.normalScale.set(0.35, 0.35);
        }
      }
      cacheRef.current.set(chave, m);
      return m;
    };
    const aplicar = (modelo: Modelo, escolha: Record<string, AcabamentoVisual> | undefined) => {
      for (const [nome, lista] of modelo.malhas) {
        const a = escolha?.[nome];
        for (const item of lista) {
          if (!a) {
            item.malha.material = item.original;
            item.malha.geometry = item.geo;
            continue;
          }
          if (a.textura && !item.geoReal) {
            item.malha.updateWorldMatrix(true, false);
            item.geoReal = geometriaComUvReal(item.geo, new THREE.Vector3().setFromMatrixScale(item.malha.matrixWorld));
          }
          item.malha.geometry = a.textura ? item.geoReal! : item.geo;
          item.malha.material = material(a);
        }
      }
    };
    aplicar(palco.principal, porMaterial);
    for (const e of palco.extras.values()) aplicar(e, materiais?.[e.slug]);
  }, [porMaterial, materiais, estado, versao]);

  const botao = (ativo = false) =>
    `inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium transition sm:px-4 ${
      ativo ? "bg-grafite text-white" : "text-grafite hover:bg-nevoa"
    }`;

  const unidade = unidades?.find((u) => u.uid === selecionada);
  const item = unidade ? produtos?.[unidade.slug] : undefined;
  const cheio = (unidades?.length ?? 0) >= MAX_UNIDADES;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[radial-gradient(ellipse_at_50%_35%,#ffffff_0%,#f3f3f3_55%,#e7e7e7_100%)]">
      <div ref={caixaRef} className="absolute inset-0 touch-none" />
      {estado === "carregando" && (
        <div className="absolute inset-0 grid place-items-center">
          <span className="flex items-center gap-3 text-xs uppercase tracking-[0.2em] text-pedra">
            <span className="h-4 w-4 animate-spin rounded-full border border-pedra/40 border-t-grafite" />
            Carregando modelo 3D
          </span>
        </div>
      )}
      {estado === "erro" && (
        <div className="absolute inset-0 grid place-items-center text-sm text-pedra">Não foi possível carregar o modelo.</div>
      )}

      {/* Item combinado selecionado: girar, repetir, trocar e tirar da cena. */}
      {estado === "pronto" && comp && unidade && item && (
        <div className="absolute inset-x-0 top-3 flex justify-center px-3 sm:top-5">
          <div className="max-w-full rounded-3xl bg-white/95 px-4 py-2.5 shadow-[0_2px_16px_rgba(0,0,0,0.08)] backdrop-blur">
            <div className="flex items-center justify-between gap-4">
              <p className="min-w-0 truncate text-xs font-medium text-tinta">
                {item.nome}
                <span className="font-light text-pedra">
                  {" · "}
                  {EIXOS.map((e) => (medidasExtras?.[item.slug]?.[e] != null ? cmDe(medidasExtras[item.slug]![e]!) : item.medidasCm[e])).join(" × ")} cm
                </span>
              </p>
              <button onClick={() => comp.selecionar(null)} aria-label="Concluir ajuste" className="shrink-0 text-xs font-medium text-cobre">Pronto</button>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-1">
              <label className="flex items-center gap-2 pr-1 text-xs text-grafite sm:pr-2">
                Girar
                <input
                  type="range" min={0} max={345} step={15}
                  value={unidade.pos?.giro ?? 0}
                  disabled={!unidade.pos}
                  onChange={(e) => unidade.pos && comp.posicionar(unidade.uid, { ...unidade.pos, giro: Number(e.target.value) })}
                  className="w-14 accent-[#b5764f] sm:w-32"
                />
              </label>
              <button onClick={() => comp.duplicar(unidade.uid)} disabled={cheio || !unidade.pos} className={`${botao()} !px-2 !py-1.5 sm:!px-3 disabled:opacity-40`}>Duplicar</button>
              <button onClick={() => comp.abrirLista(unidade.slug)} className={`${botao()} !px-2 !py-1.5 sm:!px-3`}>Trocar</button>
              <button onClick={() => comp.remover(unidade.uid)} className={`${botao()} !px-2 !py-1.5 sm:!px-3`}>Remover</button>
            </div>
          </div>
        </div>
      )}
      {(carregandoItens.length > 0 || falhou) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-20 flex justify-center">
          <span role="status" className="flex items-center gap-2 rounded-full bg-white/95 px-4 py-2 text-xs text-grafite shadow-[0_2px_16px_rgba(0,0,0,0.08)]">
            {carregandoItens.length > 0 ? (
              <><span className="h-3.5 w-3.5 animate-spin rounded-full border border-pedra/40 border-t-grafite" /> Carregando item</>
            ) : (
              <>Não foi possível carregar {falhou}.</>
            )}
          </span>
        </div>
      )}

      {estado === "pronto" && (
        <div className="absolute inset-x-0 bottom-4 flex justify-center px-3">
          <div className="flex max-w-full gap-1 overflow-x-auto rounded-full bg-white/90 p-1 [scrollbar-width:none] shadow-[0_2px_16px_rgba(0,0,0,0.08)] backdrop-blur">
            <button onClick={() => setCotas((v) => !v)} aria-pressed={cotas} className={botao(cotas)}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden><path d="M1 10h12M1 8v4M13 8v4M4 10V9M7 10V8.5M10 10V9" /></svg>
              Medidas
            </button>
            <button onClick={() => palcoRef.current?.enquadrar()} className={botao()}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden><path d="M2 5V2h3M9 2h3v3M12 9v3H9M5 12H2V9" /><circle cx="7" cy="7" r="1.5" /></svg>
              Centralizar
            </button>
            {comp && (
              <button onClick={() => comp.abrirLista()} disabled={cheio} className={`${botao()} disabled:opacity-40`}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden><path d="M7 2v10M2 7h10" /></svg>
                Combinar
              </button>
            )}
            {config && Object.keys(config.escolhas).length > 0 && (
              <button onClick={config.limpar} className={botao()}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden><path d="M2.5 7a4.5 4.5 0 1 0 1.3-3.2M2.5 2v2.5H5" /></svg>
                Original
              </button>
            )}
          </div>
        </div>
      )}
      {estado === "pronto" && !unidade && (
        <p className="pointer-events-none absolute left-5 top-5 hidden text-[10px] uppercase tracking-[0.2em] text-pedra sm:block">
          {unidades?.length ? "Arraste um item para mover · o fundo para girar" : "Arraste para girar · role para aproximar"}
        </p>
      )}
    </div>
  );
}
