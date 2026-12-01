// Cadastro das lojas e das marcas de cada uma. Sem --gravar só mostra o que faria.
//
//   node scripts/lojas.mjs                                              lista as lojas, as marcas e o link de cada uma
//   node scripts/lojas.mjs criar "Acervo" --marcas=lin-brasil,hommes    cria a loja com um código sorteado
//   node scripts/lojas.mjs criar "Specifica" --todas                    loja da própria Specifica: vê todas as marcas
//   node scripts/lojas.mjs marcas acervo --marcas=lin-brasil            troca a lista de marcas da loja
//   node scripts/lojas.mjs novo-codigo acervo                           sorteia outro código (o link antigo para de abrir)
//   node scripts/lojas.mjs desativar acervo | ativar acervo             o link para de abrir | volta a abrir
//
// A loja pode ser indicada pelo nome ou pelo código. Rodar dentro de web/.
import fs from "node:fs";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const SITE = "https://specnew.vercel.app";
const env = Object.fromEntries(
  fs.readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }),
);
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const args = process.argv.slice(2);
const [acao = "listar", alvo] = args.filter((a) => !a.startsWith("--"));
const gravar = args.includes("--gravar"), todas = args.includes("--todas");
const listaMarcas = args.find((a) => a.startsWith("--marcas="))?.slice(9).split(",").map((s) => s.trim()).filter(Boolean);

const falha = (msg) => { console.error("ERRO: " + msg); process.exit(1); };
const ok = ({ data, error }) => (error ? falha(error.message) : data);

const { data: lojas, error: semTabela } = await sb.from("lojas").select("id, nome, codigo, todas_marcas, ativa, loja_marcas(marcas(nome, slug))").order("nome");
if (semTabela) falha(`${semTabela.message}\nA migração supabase/migrations/20261130000000_lojas.sql já foi aplicada?`);
const marcas = ok(await sb.from("marcas").select("id, nome, slug, ativa"));

const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
// sem 0/o, 1/l/i: o código pode precisar ser ditado ou digitado
const LETRAS = "abcdefghjkmnpqrstuvwxyz23456789";
const sortear = (nome) => `${norm(nome)}-${Array.from({ length: 8 }, () => LETRAS[crypto.randomInt(LETRAS.length)]).join("")}`;
const achar = () => {
  if (!alvo) falha("diga qual loja (nome ou código)");
  const l = lojas.filter((x) => x.codigo === alvo || norm(x.nome) === norm(alvo));
  return l.length === 1 ? l[0] : falha(`loja não encontrada: ${alvo}`);
};
const acharMarcas = () => (listaMarcas ?? []).map((s) => marcas.find((m) => m.slug === s) ?? falha(`marca não existe: ${s} (há: ${marcas.map((m) => m.slug).join(", ")})`));
const fim = (texto) => console.log(gravar ? texto : `${texto}\n(simulação: nada foi gravado; repita com --gravar)`);

if (acao === "listar") {
  if (!lojas.length) console.log("Nenhuma loja cadastrada.");
  for (const l of lojas) {
    const nomes = l.todas_marcas ? "todas as marcas" : l.loja_marcas.map((x) => x.marcas.nome).sort().join(", ") || "nenhuma marca";
    console.log(`${l.ativa ? "" : "[desativada] "}${l.nome}: ${nomes}\n  ${SITE}/${l.codigo}`);
  }
} else if (acao === "criar") {
  if (!alvo || !norm(alvo)) falha("diga o nome da loja");
  if (lojas.some((l) => norm(l.nome) === norm(alvo))) falha(`já existe a loja ${alvo}`);
  if (todas === !!listaMarcas?.length) falha("use --marcas=<slug,slug> ou --todas");
  const ms = acharMarcas(), codigo = sortear(alvo);
  if (gravar) {
    const l = ok(await sb.from("lojas").insert({ nome: alvo, codigo, todas_marcas: todas }).select("id").single());
    if (ms.length) ok(await sb.from("loja_marcas").insert(ms.map((m) => ({ loja_id: l.id, marca_id: m.id }))));
  }
  fim(`${alvo}: ${todas ? "todas as marcas" : ms.map((m) => m.nome).join(", ")}\n  ${gravar ? `${SITE}/${codigo}` : "o código do link é sorteado ao gravar"}`);
} else if (acao === "marcas") {
  const l = achar(), ms = acharMarcas();
  if (!ms.length) falha("diga as marcas: --marcas=<slug,slug>");
  if (l.todas_marcas) falha(`${l.nome} vê todas as marcas`);
  if (gravar) {
    // põe as novas antes de tirar as antigas: a loja nunca fica sem marca no meio do caminho
    ok(await sb.from("loja_marcas").upsert(ms.map((m) => ({ loja_id: l.id, marca_id: m.id }))));
    ok(await sb.from("loja_marcas").delete().eq("loja_id", l.id).not("marca_id", "in", `(${ms.map((m) => m.id).join(",")})`));
  }
  fim(`${l.nome}: ${l.loja_marcas.map((x) => x.marcas.nome).join(", ") || "nenhuma"} -> ${ms.map((m) => m.nome).join(", ")}`);
} else if (acao === "novo-codigo") {
  const l = achar(), codigo = sortear(l.nome);
  if (gravar) ok(await sb.from("lojas").update({ codigo }).eq("id", l.id));
  fim(`${l.nome}: o link ${SITE}/${l.codigo} para de abrir${gravar ? `; o novo é ${SITE}/${codigo}` : ""}`);
} else if (acao === "desativar" || acao === "ativar") {
  const l = achar(), ativa = acao === "ativar";
  if (gravar) ok(await sb.from("lojas").update({ ativa }).eq("id", l.id));
  fim(`${l.nome}: o link ${SITE}/${l.codigo} ${ativa ? "volta a abrir" : "para de abrir"}`);
} else falha(`ação desconhecida: ${acao}`);
