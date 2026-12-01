// Grava a ficha técnica dos produtos de uma marca a partir de <pasta>/fichas.json:
//   { "<slug>": { descricao, dim: [L,P,A] em cm, medidas: [{ rotulo, l, p, a }], especificacoes, notas } }
// Só dados técnicos: recusa textos com preço (R$, %) para não publicar valor de tabela por engano.
// Uso (dentro de web/): node scripts/importar-fichas.mjs ../amostras/lin-brasil lin-brasil [--simular] [--publicar] [slug ...]
//   --publicar  depois de gravar, muda o status dos produtos para publicado (entram no ar)
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const [pasta, slugMarca, ...so] = args.filter((a) => !a.startsWith("--"));
const simular = args.includes("--simular"), publicar = args.includes("--publicar");
if (!pasta || !slugMarca) { console.error("uso: node scripts/importar-fichas.mjs <pasta> <marca> [--simular] [--publicar] [slug ...]"); process.exit(1); }
const env = Object.fromEntries(
  fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/).filter((l) => l.includes("="))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")]; })
);
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const fichas = JSON.parse(fs.readFileSync(path.join(pasta, "fichas.json"), "utf8"));

// "20% brilho" é acabamento; qualquer outro percentual ou valor em reais é preço
const comPreco = Object.entries(fichas).filter(([, f]) => /R\s?\$|\d\s*%(?!\s*brilho)|pre[cç]o|markup|desconto/i.test(JSON.stringify(f)));
if (comPreco.length) { console.error(`Texto com preço em: ${comPreco.map(([s]) => s).join(", ")}`); process.exit(1); }

const { data: marca, error: em } = await sb.from("marcas").select("id").eq("slug", slugMarca).single();
if (em) throw new Error(em.message);
const { data: produtos } = await sb.from("produtos").select("id, slug, status").eq("marca_id", marca.id);
const mm = (v) => Math.round(v * 10);
let n = 0;
const semFicha = [];
for (const p of produtos) {
  const s = p.slug.startsWith(slugMarca + "-") ? p.slug.slice(slugMarca.length + 1) : p.slug;
  if (so.length && !so.includes(s)) continue;
  const f = fichas[s];
  if (!f) { semFicha.push(s); continue; }
  n++;
  if (simular) { console.log(`${s}: ${f.dim.join(" x ")} · ${f.medidas.length} medida(s) · ${f.especificacoes.revestimentos.length} configurações`); continue; }
  const { error } = await sb.from("produtos").update({
    descricao: f.descricao, especificacoes: f.especificacoes, notas_acabamento: f.notas ?? [],
    largura_mm: mm(f.dim[0]), profundidade_mm: mm(f.dim[1]), altura_mm: mm(f.dim[2]),
    ...(publicar ? { status: "publicado" } : {}),
  }).eq("id", p.id);
  if (error) throw new Error(`${p.slug}: ${error.message}`);
  const { error: e1 } = await sb.from("produto_medidas").delete().eq("produto_id", p.id);
  if (e1) throw new Error(`${p.slug} medidas: ${e1.message}`);
  const { error: e2 } = await sb.from("produto_medidas").insert(f.medidas.map((m, ordem) => ({
    produto_id: p.id, rotulo: m.rotulo, largura_mm: mm(m.l), profundidade_mm: mm(m.p), altura_mm: mm(m.a), ordem,
  })));
  if (e2) throw new Error(`${p.slug} medidas: ${e2.message}`);
}
console.log(`${simular ? "SIMULAÇÃO: " : ""}fichas ${n} de ${produtos.length}${semFicha.length ? ` · sem ficha: ${semFicha.join(", ")}` : ""}${publicar && !simular ? " · publicados" : ""}`);
