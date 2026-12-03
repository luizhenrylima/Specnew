// Troca a miniatura de produtos já cadastrados pelas imagens <slug>.png de uma pasta (feitas com
// blender-previa-glb.py). Cada imagem vai para um caminho novo, com o hash do conteúdo, porque o CDN do Storage
// continuaria servindo a antiga no mesmo endereço. Os caminhos anteriores ficam em <pasta>/miniaturas-antes.json.
//
// Uso (dentro de web/):
//   node scripts/trocar-miniaturas.mjs <pasta> [slug ...]            só mostra o que mudaria
//   node scripts/trocar-miniaturas.mjs <pasta> [slug ...] --gravar   envia e troca no banco
//   sem slugs, usa todos os <slug>.png da pasta (menos os *-original.png)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; }),
);
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const args = process.argv.slice(2), gravar = args.includes("--gravar");
const [pasta, ...so] = args.filter((a) => !a.startsWith("--"));
if (!pasta) { console.error("uso: trocar-miniaturas.mjs <pasta> [slug ...] [--gravar]"); process.exit(1); }
const slugs = so.length ? so : fs.readdirSync(pasta).filter((a) => a.endsWith(".png") && !a.endsWith("-original.png")).map((a) => a.slice(0, -4));

const antesArq = path.join(pasta, "miniaturas-antes.json");
const antes = fs.existsSync(antesArq) ? JSON.parse(fs.readFileSync(antesArq, "utf8")) : {};
let n = 0;
for (const slug of slugs) {
  const png = path.join(pasta, `${slug}.png`);
  if (!fs.existsSync(png)) { console.log(`PULADO ${slug}: sem ${slug}.png`); continue; }
  const { data: p, error } = await sb.from("produtos").select("id, thumb_path, marcas(slug)").eq("slug", slug).single();
  if (error) { console.log(`PULADO ${slug}: ${error.message}`); continue; }
  const dados = fs.readFileSync(png);
  const destino = `${p.marcas.slug}/miniaturas/${slug}-${crypto.createHash("md5").update(dados).digest("hex").slice(0, 8)}.png`;
  if (destino === p.thumb_path) { console.log(`igual ${slug}`); continue; }
  n++;
  if (!gravar) { console.log(`${slug}: ${p.thumb_path ?? "(sem)"} -> ${destino}`); continue; }
  const { error: e1 } = await sb.storage.from("publico").upload(destino, dados, { contentType: "image/png", cacheControl: "3600", upsert: true });
  if (e1) throw new Error(`${destino}: ${e1.message}`);
  antes[slug] ??= p.thumb_path;
  fs.writeFileSync(antesArq, JSON.stringify(antes, null, 1));
  const { error: e2 } = await sb.from("produtos").update({ thumb_path: destino }).eq("id", p.id);
  if (e2) throw new Error(`${slug}: ${e2.message}`);
  console.log(`ok ${slug} -> ${destino}`);
}
console.log(`${gravar ? "" : "SIMULAÇÃO: "}${n} miniatura(s) ${gravar ? "trocadas" : "a trocar"}`);
