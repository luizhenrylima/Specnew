import * as THREE from "three";

// Leva o modelo 3D a outra medida da tabela (ex.: mesa de 180 para 240 cm) sem deformar pés, pontas e braços.
//
// Em cada eixo que muda, procura vãos sem nenhum vértice (o tampo entre os pés, a porta entre as laterais, a perna
// entre o piso e o assento) e afasta as partes: as faces que cruzam o vão esticam, o resto só anda.
// - Largura e profundidade: se o meio da peça cai num vão, um corte ali. Se o meio tem peça (pé central, encontro de
//   duas portas, emenda de almofadas), dois cortes, um de cada lado, e o meio fica parado. Sem vão: estica só a faixa
//   central (60%), que deixa braços e pontas intactos.
// - Altura: um corte na parte de baixo (pernas) e só sobe o que está acima. Sem vão: escala a partir do piso.
// - Peça redonda que cresce na mesma proporção em dois sentidos: escala por igual.
// Tudo em metros, no espaço da raiz do modelo: x = largura, y = altura (piso em y = 0), z = profundidade.

type Regra =
  // x < ate anda "menos"; x > desde anda "mais"; entre os dois (só vão, sem vértice) fica parado
  | { tipo: "corte"; ate: number; menos: number; desde: number; mais: number }
  | { tipo: "faixa"; centro: number; meia: number; fator: number }
  | { tipo: "escala"; centro: number; fator: number };

export type MalhaEsticavel = { malha: THREE.Mesh; base: THREE.BufferGeometry };

// Coordenadas de todos os vértices no espaço da raiz, por eixo.
function pontos(malhas: MalhaEsticavel[], raiz: THREE.Object3D) {
  const inv = new THREE.Matrix4().copy(raiz.matrixWorld).invert();
  let n = 0;
  for (const m of malhas) n += m.base.getAttribute("position").count;
  const out = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const v = new THREE.Vector3(), mat = new THREE.Matrix4();
  let i = 0;
  for (const m of malhas) {
    mat.multiplyMatrices(inv, m.malha.matrixWorld);
    const pos = m.base.getAttribute("position");
    for (let k = 0; k < pos.count; k++, i++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(mat);
      out[0][i] = v.x; out[1][i] = v.y; out[2][i] = v.z;
    }
  }
  return out;
}

type Vao = { de: number; ate: number; tam: number };

// Vãos entre vértices consecutivos (valores já ordenados).
function vaos(s: Float32Array): Vao[] {
  const out: Vao[] = [];
  for (let k = 1; k < s.length; k++) if (s[k] > s[k - 1]) out.push({ de: s[k - 1], ate: s[k], tam: s[k] - s[k - 1] });
  return out;
}

// Maior vão cujo meio cai em [de, ate]; perto do alvo desempata.
function maior(lista: Vao[], de: number, ate: number, alvo: number) {
  let melhor: Vao | null = null, nota = -Infinity;
  for (const v of lista) {
    const meio = (v.de + v.ate) / 2;
    if (meio < de || meio > ate) continue;
    const n = v.tam - 0.05 * Math.abs(meio - alvo);
    if (n > nota) { nota = n; melhor = v; }
  }
  return melhor;
}

function planejar(eixo: 0 | 1 | 2, valores: Float32Array, lo: number, hi: number, alvo: number, redonda: boolean): Regra | null {
  const L = hi - lo, delta = alvo - L;
  if (L <= 0 || Math.abs(delta) < 0.002) return null;
  const centro = (lo + hi) / 2;
  if (redonda) return { tipo: "escala", centro: eixo === 1 ? lo : centro, fator: alvo / L };
  const lista = vaos(Float32Array.from(valores).sort());
  const minimo = Math.max(0.04 * L, 0.02);
  // diminuir: o vão precisa ser maior que o quanto as partes se aproximam
  const cabe = (v: Vao | null, encolhe: number) => !!v && v.tam >= Math.max(minimo, delta < 0 ? encolhe + 0.005 : 0);

  if (eixo === 1) {
    const v = maior(lista, lo + 0.05 * L, lo + 0.7 * L, lo + 0.35 * L);
    if (cabe(v, -delta)) {
      const em = (v!.de + v!.ate) / 2;
      return { tipo: "corte", ate: em, menos: 0, desde: em, mais: delta };
    }
    return { tipo: "escala", centro: lo, fator: alvo / L };
  }

  const meio = lista.find((v) => v.de <= centro && v.ate >= centro) ?? null;
  if (cabe(meio, -delta)) return { tipo: "corte", ate: centro, menos: -delta / 2, desde: centro, mais: delta / 2 };
  const esq = maior(lista, lo + 0.05 * L, centro, centro), dir = maior(lista, centro, hi - 0.05 * L, centro);
  if (cabe(esq, -delta / 2) && cabe(dir, -delta / 2)) {
    return { tipo: "corte", ate: (esq!.de + esq!.ate) / 2, menos: -delta / 2, desde: (dir!.de + dir!.ate) / 2, mais: delta / 2 };
  }
  const meia = 0.3 * L, fator = (2 * meia + delta) / (2 * meia);
  if (fator < 0.5 || fator > 3) return { tipo: "escala", centro, fator: alvo / L };
  return { tipo: "faixa", centro, meia, fator };
}

function aplicar(r: Regra, x: number) {
  if (r.tipo === "corte") return x < r.ate ? x + r.menos : x > r.desde ? x + r.mais : x;
  if (r.tipo === "escala") return r.centro + (x - r.centro) * r.fator;
  const d = x - r.centro;
  if (Math.abs(d) <= r.meia) return r.centro + d * r.fator;
  return x + Math.sign(d) * r.meia * (r.fator - 1);
}

// Quanto o eixo estica naquele ponto (1 = só anda). Serve para corrigir as normais das faces esticadas.
function fator(r: Regra | null, x: number) {
  if (!r || r.tipo === "corte") return 1;
  if (r.tipo === "escala") return r.fator;
  return Math.abs(x - r.centro) <= r.meia ? r.fator : 1;
}

// Uma geometria nova por malha, maior (ou menor) em "delta" metros em cada eixo do espaço da raiz.
// As geometrias originais não mudam.
export function esticar(malhas: MalhaEsticavel[], raiz: THREE.Object3D, delta: THREE.Vector3): THREE.BufferGeometry[] {
  raiz.updateWorldMatrix(true, true);
  const p = pontos(malhas, raiz);
  const lo = [0, 1, 2].map((e) => p[e].reduce((a, b) => Math.min(a, b), Infinity));
  const hi = [0, 1, 2].map((e) => p[e].reduce((a, b) => Math.max(a, b), -Infinity));
  const tam = [0, 1, 2].map((e) => hi[e] - lo[e]);
  const alvos = [tam[0] + delta.x, tam[1] + delta.y, tam[2] + delta.z];
  // peça redonda que cresce na mesma proporção nos dois sentidos (mesa e pufe redondos na planta, espelho redondo
  // de pé): escala por igual. Redonda = nenhum vértice perto dos cantos da caixa.
  const r = alvos.map((a, e) => a / tam[e]);
  const porIgual = [false, false, false];
  for (const [a, b] of [[0, 2], [0, 1], [2, 1]] as const) {
    if (Math.abs(r[a] - 1) < 0.002 || Math.abs(r[a] - r[b]) > 0.02 || porIgual[a] || porIgual[b]) continue;
    const ca = (lo[a] + hi[a]) / 2, cb = (lo[b] + hi[b]) / 2, ha = tam[a] / 2, hb = tam[b] / 2;
    let canto = 0;
    for (let i = 0; i < p[a].length; i++) canto = Math.max(canto, Math.abs(p[a][i] - ca) / ha + Math.abs(p[b][i] - cb) / hb);
    if (canto < 1.6) porIgual[a] = porIgual[b] = true;
  }
  const regras = ([0, 1, 2] as const).map((e) => planejar(e, p[e], lo[e], hi[e], alvos[e], porIgual[e]));

  const inv = new THREE.Matrix4().copy(raiz.matrixWorld).invert();
  const mat = new THREE.Matrix4(), volta = new THREE.Matrix4(), v = new THREE.Vector3(), n = new THREE.Vector3();
  const nIda = new THREE.Matrix3(), nVolta = new THREE.Matrix3();
  const deforma = regras.some((r) => r && r.tipo !== "corte");
  return malhas.map((m) => {
    const g = m.base.clone();
    if (regras.every((r) => !r)) return g;
    mat.multiplyMatrices(inv, m.malha.matrixWorld);
    volta.copy(mat).invert();
    nIda.getNormalMatrix(mat);
    nVolta.getNormalMatrix(volta);
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    // escala e faixa mudam a inclinação das faces: a normal vai junto (dividida pelo quanto cada eixo esticou)
    const nor = deforma ? (g.getAttribute("normal") as THREE.BufferAttribute | undefined) : undefined;
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(mat);
      if (nor) {
        n.fromBufferAttribute(nor, k).applyMatrix3(nIda);
        n.set(n.x / fator(regras[0], v.x), n.y / fator(regras[1], v.y), n.z / fator(regras[2], v.z)).applyMatrix3(nVolta).normalize();
        nor.setXYZ(k, n.x, n.y, n.z);
      }
      v.set(
        regras[0] ? aplicar(regras[0], v.x) : v.x,
        regras[1] ? aplicar(regras[1], v.y) : v.y,
        regras[2] ? aplicar(regras[2], v.z) : v.z,
      ).applyMatrix4(volta);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    if (nor) nor.needsUpdate = true;
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  });
}
