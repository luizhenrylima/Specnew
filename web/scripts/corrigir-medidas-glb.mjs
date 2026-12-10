// Leva o 3D de um produto à medida da tabela, com a mesma regra do visualizador (src/lib/esticar.ts): pés, pontas e
// braços não deformam; o que muda são os vãos e a faixa do meio. Para modelos que a fábrica desenhou numa medida
// diferente da que vende.
//
// Uso (dentro de web/):
//   node scripts/corrigir-medidas-glb.mjs <pasta> <slug>=<L>x<P>x<A> [...]            só prepara, na pasta
//   node scripts/corrigir-medidas-glb.mjs <pasta> <slug>=<L>x<P>x<A> [...] --gravar   envia e troca no banco
//   medidas em cm (ponto decimal). Altura "-" (ex.: slug=120x100x-) mantém a altura do 3D e não muda a altura no banco
//   (sofás em que a tabela mede sem as almofadas do encosto).
//   Lista longa: --lista=<arquivo.json> com [{ "slug": ..., "alvo": "LxPxA" }, ...]. <pasta> guarda o original (<slug>-original.glb), o corrigido (<slug>.glb) e,
//   se existir, a miniatura nova (<slug>.png, feita com blender-previa-glb.py), que também é enviada.
//
// Sempre parte do original guardado: rodar de novo não estica duas vezes. O GLB novo vai para um caminho novo
// (o CDN do Storage continuaria servindo o antigo no mesmo endereço); depois gere os downloads de novo.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import * as THREE from "three";
import { NodeIO } from "@gltf-transform/core";
import { createClient } from "@supabase/supabase-js";
import { esticar } from "../src/lib/esticar.ts";

const env = Object.fromEntries(
  fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; }),
);
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const io = new NodeIO();

const args = process.argv.slice(2), gravar = args.includes("--gravar");
const [pasta, ...pedidos] = args.filter((a) => !a.startsWith("--"));
const arqLista = args.find((a) => a.startsWith("--lista="))?.slice(8);
if (arqLista) pedidos.push(...JSON.parse(fs.readFileSync(arqLista, "utf8")).map((x) => `${x.slug}=${x.alvo}`));
const lista = pedidos.map((p) => {
  const m = p.match(/^([a-z0-9-]+)=([\d.]+)x([\d.]+)x([\d.]+|-)$/);
  if (!m) throw new Error(`não entendi "${p}" (use slug=LxPxA em cm)`);
  return { slug: m[1], L: +m[2], P: +m[3], A: m[4] === "-" ? null : +m[4] };
});
if (!pasta || !lista.length) { console.error("uso: corrigir-medidas-glb.mjs <pasta> <slug>=<L>x<P>x<A> [...] [--gravar]"); process.exit(1); }
fs.mkdirSync(pasta, { recursive: true });

const cm = (v) => Math.round(v * 1000) / 10;

// Caixa de todas as malhas no espaço da raiz (x = largura, y = altura, z = profundidade, em metros).
function caixa(geos, matrizes) {
  const b = new THREE.Box3(), v = new THREE.Vector3();
  geos.forEach((g, i) => {
    const pos = g.getAttribute("position");
    for (let k = 0; k < pos.count; k++) b.expandByPoint(v.fromBufferAttribute(pos, k).applyMatrix4(matrizes[i]));
  });
  return b.getSize(new THREE.Vector3());
}

for (const { slug, L, P, A: alturaPedida } of lista) {
  const { data: p, error } = await sb.from("produtos").select("id, slug, glb_path, thumb_path, marcas(slug)").eq("slug", slug).single();
  if (error) throw new Error(`${slug}: ${error.message}`);
  const original = path.join(pasta, `${slug}-original.glb`);
  if (!fs.existsSync(original)) {
    const { data: blob, error: e } = await sb.storage.from("publico").download(p.glb_path);
    if (e) throw new Error(`${slug}: ${e.message}`);
    fs.writeFileSync(original, Buffer.from(await blob.arrayBuffer()));
  }
  const doc = await io.readBinary(new Uint8Array(fs.readFileSync(original)));

  // uma malha do three por primitiva, com a posição do nó no mundo
  const raiz = new THREE.Object3D(), itens = [], usados = new Set();
  const proprio = (prim, sem) => {
    let a = prim.getAttribute(sem);
    if (!a) return null;
    if (usados.has(a)) { a = a.clone(); prim.setAttribute(sem, a); }
    usados.add(a);
    return a;
  };
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const mundo = new THREE.Matrix4().fromArray(node.getWorldMatrix());
    for (const prim of mesh.listPrimitives()) {
      const pos = proprio(prim, "POSITION"), nor = proprio(prim, "NORMAL");
      const base = new THREE.BufferGeometry();
      base.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos.getArray()), 3));
      if (nor) base.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nor.getArray()), 3));
      const malha = new THREE.Mesh(base);
      malha.matrixAutoUpdate = false;
      malha.matrix.copy(mundo);
      raiz.add(malha);
      itens.push({ pos, nor, malha, base });
    }
  }
  raiz.updateWorldMatrix(true, true);
  const matrizes = itens.map((i) => i.malha.matrixWorld);
  const antes = caixa(itens.map((i) => i.base), matrizes);
  const A = alturaPedida ?? antes.y * 100; // "-": fica a altura do 3D
  const delta = new THREE.Vector3(L / 100 - antes.x, A / 100 - antes.y, P / 100 - antes.z);
  const novas = esticar(itens.map(({ malha, base }) => ({ malha, base })), raiz, delta);
  itens.forEach((it, i) => {
    it.pos.setArray(new Float32Array(novas[i].getAttribute("position").array));
    if (it.nor) it.nor.setArray(new Float32Array(novas[i].getAttribute("normal").array));
  });
  const depois = caixa(novas, matrizes);
  const glb = Buffer.from(await io.writeBinary(doc));
  fs.writeFileSync(path.join(pasta, `${slug}.glb`), glb);
  const erro = Math.max(Math.abs(depois.x * 100 - L), Math.abs(depois.z * 100 - P), Math.abs(depois.y * 100 - A));
  console.log(`${slug}: ${cm(antes.x)}x${cm(antes.z)}x${cm(antes.y)} -> ${cm(depois.x)}x${cm(depois.z)}x${cm(depois.y)} (tabela ${L}x${P}x${alturaPedida ?? "-"})${erro > 0.5 ? "  ATENÇÃO: não chegou na medida" : ""}`);
  if (!gravar) continue;
  if (erro > 0.5) throw new Error(`${slug}: não chegou na medida, nada enviado`);

  const marca = p.marcas.slug, versao = crypto.createHash("md5").update(glb).digest("hex").slice(0, 8);
  const enviar = async (destino, dados, tipo) => {
    const { error: e } = await sb.storage.from("publico").upload(destino, dados, { contentType: tipo, cacheControl: "3600", upsert: true });
    if (e) throw new Error(`${destino}: ${e.message}`);
    return destino;
  };
  const mudar = {
    glb_path: await enviar(`${marca}/${slug}-${versao}.glb`, glb, "model/gltf-binary"),
    largura_mm: Math.round(L * 10), profundidade_mm: Math.round(P * 10),
    ...(alturaPedida != null ? { altura_mm: Math.round(A * 10) } : {}),
  };
  const png = path.join(pasta, `${slug}.png`);
  if (fs.existsSync(png)) mudar.thumb_path = await enviar(`${marca}/miniaturas/${slug}-${versao}.png`, fs.readFileSync(png), "image/png");
  const { error: e2 } = await sb.from("produtos").update(mudar).eq("id", p.id);
  if (e2) throw new Error(`${slug}: ${e2.message}`);
  console.log(`   enviado: ${mudar.glb_path}${mudar.thumb_path ? " + miniatura" : ""}`);
}
