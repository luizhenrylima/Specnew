// Miniaturas dos produtos que estão sem foto (cartões do Combinar e lista da marca).
//
//   node scripts/miniaturas.mjs baixar hommes <pasta>            copia os .glb publicados da marca, só dos produtos sem foto
//   blender -b -P scripts/blender-miniaturas.py -- <pasta> <saída>
//   node scripts/miniaturas.mjs enviar hommes <saída>            sem --gravar só mostra o que faria
//
// Só preenche produto sem foto: nunca troca uma que já existe. Rodar dentro de web/.
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  fs.readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }),
);
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const falha = (msg) => { console.error("ERRO: " + msg); process.exit(1); };

const args = process.argv.slice(2), gravar = args.includes("--gravar");
const [acao, marca, pasta] = args.filter((a) => !a.startsWith("--"));
if (!["baixar", "enviar"].includes(acao) || !marca || !pasta) falha("uso: miniaturas.mjs <baixar|enviar> <marca> <pasta> [--gravar]");

const { data: produtos, error } = await sb.from("produtos")
  .select("id, slug, glb_path, marcas!inner(slug)").eq("marcas.slug", marca).is("thumb_path", null).not("glb_path", "is", null).order("slug");
if (error) falha(error.message);
console.log(`${marca}: ${produtos.length} produtos sem foto`);

if (acao === "baixar") {
  fs.mkdirSync(pasta, { recursive: true });
  for (const p of produtos) {
    const { data, error: e } = await sb.storage.from("publico").download(p.glb_path);
    if (e) { console.log(`FALHOU ${p.slug}: ${e.message}`); continue; }
    fs.writeFileSync(path.join(pasta, `${p.slug}.glb`), Buffer.from(await data.arrayBuffer()));
  }
} else {
  let prontos = 0, faltam = 0;
  for (const p of produtos) {
    const arq = path.join(pasta, `${p.slug}.png`);
    const png = fs.existsSync(arq) ? fs.readFileSync(arq) : null;
    if (!png || png.toString("latin1", 1, 4) !== "PNG" || png.readUInt32BE(16) !== 420 || png.readUInt32BE(20) !== 320) {
      console.log(`SEM IMAGEM ${p.slug}`); faltam++; continue;
    }
    if (gravar) {
      const destino = `${marca}/miniaturas/${p.slug}.png`;
      const { error: e1 } = await sb.storage.from("publico").upload(destino, png, { contentType: "image/png", cacheControl: "3600", upsert: true });
      if (e1) falha(`${p.slug}: ${e1.message}`);
      const { error: e2 } = await sb.from("produtos").update({ thumb_path: destino }).eq("id", p.id).is("thumb_path", null);
      if (e2) falha(`${p.slug}: ${e2.message}`);
    }
    prontos++;
  }
  console.log(`${prontos} miniaturas ${gravar ? "enviadas" : "prontas para enviar"}, ${faltam} sem imagem`);
  if (!gravar) console.log("(simulação: nada foi gravado; repita com --gravar)");
}
