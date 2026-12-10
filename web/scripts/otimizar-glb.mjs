// Deixa os GLB publicados mais leves para o visualizador, sem mudar o que aparece na tela:
//   - junta vértices idênticos (mesma posição, normal, UV...): os mesmos triângulos, com bem menos dados;
//   - textura com mais de 4096 px no lado maior volta para 4096 px (acima disso a placa de vídeo do celular
//     reduz sozinha, e no computador não aparece diferença no tamanho do palco);
//   - textura de cor em PNG sem transparência vira JPEG qualidade 92, cor cheia (4:4:4).
// Mapas de normal/rugosidade e PNG com transparência continuam PNG.
// O GLB novo vai para um caminho novo (nome com hash, cache longo) e o produto passa a apontar para ele.
// O arquivo antigo continua no Storage. Os downloads (OBJ, FBX, SKP...) não são refeitos aqui.
// Usa o sharp que já vem com o Next.
//
// Uso (dentro de web/):
//   node scripts/otimizar-glb.mjs <pasta de trabalho> [--min-mb=1.5] [--marca=slug] [--gravar] [produto ...]
// Sem --gravar só simula: baixa, otimiza, confere e mostra o ganho (grava os GLB novos na pasta de trabalho).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const opc = Object.fromEntries(args.filter((a) => a.startsWith("--")).map((a) => { const [k, v] = a.slice(2).split("="); return [k, v ?? true]; }));
const [pasta, ...soProdutos] = args.filter((a) => !a.startsWith("--"));
if (!pasta) { console.error("uso: node scripts/otimizar-glb.mjs <pasta> [--min-mb=1.5] [--marca=slug] [--gravar] [produto ...]"); process.exit(1); }
const MIN_BYTES = Number(opc["min-mb"] ?? 1.5) * 1048576;
const LADO_MAX = 4096;
const gravar = !!opc.gravar;

const env = Object.fromEntries(
  fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/).filter((l) => l.includes("="))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; })
);
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const io = new NodeIO();
const publico = `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/publico/`;

// ---------- vértices idênticos ----------
function juntarVertices(doc) {
  let antes = 0, depois = 0;
  for (const malha of doc.getRoot().listMeshes()) {
    for (const prim of malha.listPrimitives()) {
      if (prim.getMode() !== 4 || prim.listTargets().length) continue;
      const nomes = prim.listSemantics();
      const attrs = nomes.map((s) => prim.getAttribute(s));
      const n = attrs[0].getCount();
      const chave = new Map(), novoDe = new Uint32Array(n), manter = [];
      const el = attrs.map((a) => new Array(a.getElementSize()));
      for (let v = 0; v < n; v++) {
        let k = "";
        attrs.forEach((a, i) => { k += a.getElement(v, el[i]).join(",") + ";"; });
        let id = chave.get(k);
        if (id === undefined) { id = manter.length; chave.set(k, id); manter.push(v); }
        novoDe[v] = id;
      }
      antes += n; depois += manter.length;
      if (manter.length === n) continue;
      nomes.forEach((s, i) => {
        const a = attrs[i], tam = a.getElementSize(), velho = a.getArray();
        const arr = new velho.constructor(manter.length * tam);
        manter.forEach((v, j) => { for (let c = 0; c < tam; c++) arr[j * tam + c] = velho[v * tam + c]; });
        const novo = doc.createAccessor().setType(a.getType()).setArray(arr).setNormalized(a.getNormalized()).setBuffer(a.getBuffer());
        prim.setAttribute(s, novo);
        if (a.listParents().every((p) => p === doc.getRoot())) a.dispose();
      });
      const idx = prim.getIndices(), velhos = idx.getArray();
      const Tipo = manter.length > 65535 ? Uint32Array : Uint16Array;
      const novos = new Tipo(velhos.length);
      for (let i = 0; i < velhos.length; i++) novos[i] = novoDe[velhos[i]];
      prim.setIndices(doc.createAccessor().setType("SCALAR").setArray(novos).setBuffer(idx.getBuffer()));
      if (idx.listParents().every((p) => p === doc.getRoot())) idx.dispose();
    }
  }
  return { antes, depois };
}

// ---------- texturas ----------
async function ajustarTexturas(doc) {
  const naoCor = new Set();
  for (const m of doc.getRoot().listMaterials()) {
    for (const t of [m.getNormalTexture(), m.getMetallicRoughnessTexture(), m.getOcclusionTexture()]) if (t) naoCor.add(t);
  }
  const log = [];
  for (const t of doc.getRoot().listTextures()) {
    const img = t.getImage(), mime = t.getMimeType();
    const meta = await sharp(img).metadata();
    const grande = Math.max(meta.width, meta.height) > LADO_MAX;
    const opaca = !meta.hasAlpha || (await sharp(img).stats()).isOpaque;
    const virarJpeg = mime === "image/png" && opaca && !naoCor.has(t);
    if (!grande && !virarJpeg) continue;
    let p = sharp(img);
    if (grande) p = p.resize({ width: LADO_MAX, height: LADO_MAX, fit: "inside", kernel: "lanczos3" });
    const jpeg = mime === "image/jpeg" || virarJpeg;
    const saida = jpeg ? await p.jpeg({ quality: 92, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer() : await p.png({ compressionLevel: 9 }).toBuffer();
    if (saida.length >= img.length) continue;
    const m2 = await sharp(saida).metadata();
    t.setImage(new Uint8Array(saida)).setMimeType(jpeg ? "image/jpeg" : "image/png");
    if (t.getURI()) t.setURI(t.getURI().replace(/\.\w+$/, jpeg ? ".jpg" : ".png"));
    log.push(`${meta.width}x${meta.height} ${mime.split("/")[1]} ${(img.length / 1048576).toFixed(1)}MB -> ${m2.width}x${m2.height} ${jpeg ? "jpeg" : "png"} ${(saida.length / 1048576).toFixed(1)}MB`);
  }
  return log;
}

// ---------- conferência: o que aparece tem que ser igual ----------
function resumo(doc) {
  const r = doc.getRoot();
  let tri = 0;
  const caixas = [];
  for (const m of r.listMeshes()) for (const p of m.listPrimitives()) {
    tri += p.getIndices().getCount() / 3;
    const pos = p.getAttribute("POSITION");
    caixas.push([...pos.getMin([]), ...pos.getMax([])].map((v) => v.toFixed(5)).join(","));
  }
  return {
    materiais: r.listMaterials().map((m) => m.getName()).join("|"),
    nos: r.listNodes().map((n) => n.getName()).join("|"),
    malhas: r.listMeshes().length, tri, texturas: r.listTextures().length,
    caixas: caixas.join(";"),
    usoMat: r.listMeshes().flatMap((m) => m.listPrimitives().map((p) => p.getMaterial()?.getName() ?? "")).join("|"),
  };
}

// ---------- execução ----------
fs.mkdirSync(pasta, { recursive: true });
let q = sb.from("produtos").select("id, slug, glb_path, marca_id, marcas(slug)").not("glb_path", "is", null);
if (soProdutos.length) q = q.in("slug", soProdutos);
if (opc.marca) { const { data: m } = await sb.from("marcas").select("id").eq("slug", opc.marca).single(); q = q.eq("marca_id", m.id); }
const produtos = [];
for (let de = 0; ; de += 1000) { const { data, error } = await q.range(de, de + 999); if (error) throw error; produtos.push(...data); if (data.length < 1000) break; }

const arqRegistro = path.join(pasta, "registro.json");
const registro = fs.existsSync(arqRegistro) ? JSON.parse(fs.readFileSync(arqRegistro, "utf8")) : {};
let totAntes = 0, totDepois = 0, feitos = 0;
for (const p of produtos) {
  if (registro[p.slug]?.depois === p.glb_path) continue; // já otimizado
  const tam = Number((await fetch(publico + p.glb_path, { method: "HEAD" })).headers.get("content-length"));
  if (!soProdutos.length && tam < MIN_BYTES) continue;
  try {
    const original = new Uint8Array(await (await fetch(publico + p.glb_path)).arrayBuffer());
    const doc = await io.readBinary(original);
    const antes = resumo(doc);
    const v = juntarVertices(doc);
    const tex = await ajustarTexturas(doc);
    const novo = await io.writeBinary(doc);
    const depois = resumo(await io.readBinary(novo));
    const dif = Object.keys(antes).filter((k) => antes[k] !== depois[k]);
    if (dif.length) { console.log(`PULEI ${p.slug}: mudou ${dif.join(", ")}`); continue; }
    if (novo.length > original.length * 0.9) { console.log(`igual ${p.slug} (${(original.length / 1048576).toFixed(1)}MB, ganho < 10%)`); continue; }
    totAntes += original.length; totDepois += novo.length; feitos++;
    const hash = crypto.createHash("md5").update(novo).digest("hex").slice(0, 8);
    const destino = `${path.posix.dirname(p.glb_path)}/${p.slug}-${hash}.glb`;
    fs.writeFileSync(path.join(pasta, `${p.slug}.glb`), novo);
    console.log(`${gravar ? "OK" : "simulado"} ${p.slug}: ${(original.length / 1048576).toFixed(1)} -> ${(novo.length / 1048576).toFixed(1)} MB  vértices ${v.antes} -> ${v.depois}${tex.length ? "  texturas: " + tex.join("; ") : ""}`);
    if (!gravar) continue;
    const { error: e1 } = await sb.storage.from("publico").upload(destino, novo, { contentType: "model/gltf-binary", cacheControl: "31536000", upsert: true });
    if (e1) throw new Error(e1.message);
    const { data: upd, error: e2 } = await sb.from("produtos").update({ glb_path: destino }).eq("id", p.id).eq("glb_path", p.glb_path).select("id");
    if (e2) throw new Error(e2.message);
    if (!upd.length) { console.log(`  ${p.slug}: o produto mudou no meio do caminho, não troquei`); continue; }
    registro[p.slug] = { antes: p.glb_path, depois: destino, mbAntes: +(original.length / 1048576).toFixed(2), mbDepois: +(novo.length / 1048576).toFixed(2) };
    fs.writeFileSync(arqRegistro, JSON.stringify(registro, null, 1));
  } catch (e) {
    console.log(`ERRO ${p.slug}: ${e.message}`);
  }
}
console.log(`\n${feitos} GLB ${gravar ? "trocados" : "simulados"}: ${(totAntes / 1048576).toFixed(0)} MB -> ${(totDepois / 1048576).toFixed(0)} MB`);
