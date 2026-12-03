// Biblioteca de acabamentos própria de uma marca, a partir de imagens locais (amostras, texturas dos blocos).
//   <pasta>/acabamentos-fonte.json  [{ codigo, nome, colecao, categoria, fonte, girar?, cm, rug }]
//   <pasta>/familias.json           [{ familia, rotulo, colecoes, brilho? }]  (regra da marca: família -> coleções)
// Sem --gravar só trata as imagens (emendáveis, com relevo e miniatura) em <pasta>/acabamentos-web.
// Uso (dentro de web/): node scripts/acabamentos-marca.mjs ../amostras/lin-brasil "Lin Brasil" lin-brasil [--gravar]
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const [pasta, nomeMarca, slugMarca] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const gravar = process.argv.includes("--gravar");
if (!pasta || !nomeMarca || !slugMarca) { console.error("uso: node scripts/acabamentos-marca.mjs <pasta> <nome> <slug> [--gravar]"); process.exit(1); }
const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, "..", "..");
const BLENDER = process.env.BLENDER ?? path.join(raiz, "ferramentas", "blender-4.2.23-windows-x64", "blender.exe");
const abs = (f) => path.resolve(pasta, f).split(path.sep).join("/");
const lista = JSON.parse(fs.readFileSync(path.join(pasta, "acabamentos-fonte.json"), "utf8"));
const web = abs("acabamentos-web"), giradas = abs("acabamentos-giradas");
fs.mkdirSync(web, { recursive: true });
fs.mkdirSync(giradas, { recursive: true });

const girar = lista.filter((x) => x.girar).map((x) => `${abs(x.fonte)}|${giradas}/${x.codigo}.jpg`);
if (girar.length) spawnSync(BLENDER, ["-b", "-P", path.join(aqui, "blender-girar.py"), "--", ...girar], { encoding: "utf8" });
fs.writeFileSync(`${web}/lista.txt`, lista.map((x) => `${x.girar ? `${giradas}/${x.codigo}.jpg` : abs(x.fonte)}|${web}/${x.codigo}`).join("\n"));
const r = spawnSync(BLENDER, ["-b", "-P", path.join(aqui, "blender-texturas-melhorar.py"), "--", `${web}/lista.txt`], { encoding: "utf8", maxBuffer: 1 << 28, timeout: 3_600_000 });
const prontas = lista.filter((x) => fs.existsSync(`${web}/${x.codigo}-cor.jpg`));
console.log(`Texturas tratadas: ${prontas.length} de ${lista.length}`);
if (prontas.length < lista.length) console.log((r.stdout + r.stderr).split("\n").slice(-15).join("\n"));
if (!gravar) process.exit(0);

const env = Object.fromEntries(
  fs.readFileSync(path.join(aqui, "..", ".env.local"), "utf8").split(/\r?\n/).filter((l) => l.includes("="))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; })
);
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data: marca, error: em } = await sb.from("marcas").select("id").eq("slug", slugMarca).single();
if (em) throw new Error(`marca ${slugMarca}: ${em.message}`);
const enviar = async (destino, arquivo) => {
  const { error } = await sb.storage.from("publico").upload(destino, fs.readFileSync(arquivo), { contentType: "image/jpeg", upsert: true });
  if (error) throw new Error(`${destino}: ${error.message}`);
  return destino;
};
const { data: existentes } = await sb.from("acabamentos").select("id, codigo").eq("marca_id", marca.id);
const idPorCodigo = new Map(existentes.map((x) => [x.codigo, x.id]));
let n = 0;
for (const [ordem, it] of lista.entries()) {
  const rec = JSON.parse(fs.readFileSync(`${web}/${it.codigo}-recorte.json`, "utf8"));
  // cm = largura real da foto; a altura acompanha a proporção da imagem tratada
  const prop = it.proporcao ?? 1;
  const base = `acabamentos/${slugMarca}/${it.codigo}`;
  const linha = {
    marca_id: marca.id, codigo: it.codigo, nome: it.nome, categoria: it.categoria, fornecedor: nomeMarca, colecao: it.colecao,
    rugosidade: it.rug, metalico: it.metal ?? 0, ordem, ativo: true, cor_hex: null,
    tamanho_real_cm: +(it.cm * rec.largura).toFixed(1), tamanho_real_altura_cm: +(it.cm * prop * rec.altura).toFixed(1),
    textura_cor_path: await enviar(`${base}-cor.jpg`, `${web}/${it.codigo}-cor.jpg`),
    textura_normal_path: await enviar(`${base}-normal.jpg`, `${web}/${it.codigo}-normal.jpg`),
    textura_miniatura_path: await enviar(`${base}-mini.jpg`, `${web}/${it.codigo}-mini.jpg`),
  };
  const id = idPorCodigo.get(it.codigo);
  const { error } = id ? await sb.from("acabamentos").update(linha).eq("id", id) : await sb.from("acabamentos").insert(linha);
  if (error) throw new Error(`${it.codigo}: ${error.message}`);
  n++;
}
const familias = JSON.parse(fs.readFileSync(path.join(pasta, "familias.json"), "utf8"));
const { error: ef } = await sb.from("marca_familias").upsert(
  familias.map((f, ordem) => ({ marca_id: marca.id, familia: f.familia, rotulo: f.rotulo, colecoes: f.colecoes, brilho: f.brilho ?? null, ordem })),
  { onConflict: "marca_id,familia" });
if (ef) throw new Error(ef.message);
console.log(`Acabamentos gravados: ${n} · famílias: ${familias.length}`);
