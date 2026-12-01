import "server-only";

import { randomInt } from "node:crypto";
import { criarClienteAdmin } from "@/lib/supabase/server";

// Cadastro das lojas (tela /admin). As mesmas regras do web/scripts/lojas.mjs.
// Quem chama confere o administrador antes: aqui a chave de serviço ignora as regras do banco.
export type MarcaAdmin = { id: string; nome: string; ativa: boolean };
export type LojaAdmin = { id: string; nome: string; codigo: string; todasMarcas: boolean; ativa: boolean; marcas: string[] };

export class ErroLoja extends Error {}

const conferir = (error: { message: string } | null, acao: string) => {
  if (error) throw new Error(`Erro ao ${acao}: ${error.message}`);
};

export const normalizar = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// sem 0/o, 1/l/i: o código pode precisar ser ditado ou digitado
const LETRAS = "abcdefghjkmnpqrstuvwxyz23456789";
const sortearCodigo = (nome: string) =>
  `${normalizar(nome).slice(0, 40).replace(/-+$/, "")}-${Array.from({ length: 8 }, () => LETRAS[randomInt(LETRAS.length)]).join("")}`;

export async function listarMarcas(): Promise<MarcaAdmin[]> {
  const { data, error } = await criarClienteAdmin().from("marcas").select("id, nome, ativa").order("nome");
  conferir(error, "ler as marcas");
  return (data ?? []) as MarcaAdmin[];
}

export async function listarLojas(): Promise<LojaAdmin[]> {
  const { data, error } = await criarClienteAdmin()
    .from("lojas").select("id, nome, codigo, todas_marcas, ativa, loja_marcas(marca_id)").order("nome");
  conferir(error, "ler as lojas");
  return (data ?? []).map((l) => ({
    id: l.id, nome: l.nome, codigo: l.codigo, todasMarcas: l.todas_marcas, ativa: l.ativa,
    marcas: ((l.loja_marcas ?? []) as { marca_id: string }[]).map((x) => x.marca_id),
  }));
}

async function validar(nomeBruto: string, marcas: string[], lojas: LojaAdmin[], id?: string) {
  const nome = nomeBruto.trim().replace(/\s+/g, " ");
  if (!nome) throw new ErroLoja("Escreva o nome da loja.");
  if (nome.length > 60) throw new ErroLoja("O nome pode ter até 60 letras.");
  if (!normalizar(nome)) throw new ErroLoja("O nome precisa ter letras ou números.");
  if (lojas.some((l) => l.id !== id && normalizar(l.nome) === normalizar(nome))) throw new ErroLoja(`Já existe a loja ${nome}.`);
  const existentes = new Set((await listarMarcas()).map((m) => m.id));
  const escolhidas = [...new Set(marcas)].filter((m) => existentes.has(m));
  return { nome, escolhidas };
}

const achar = (lojas: LojaAdmin[], id: string) => {
  const l = lojas.find((x) => x.id === id);
  if (!l) throw new ErroLoja("Esta loja não existe mais. Atualize a página.");
  return l;
};

export async function criarLoja(nomeBruto: string, marcas: string[]) {
  const { nome, escolhidas } = await validar(nomeBruto, marcas, await listarLojas());
  if (!escolhidas.length) throw new ErroLoja("Escolha pelo menos uma marca.");
  const sb = criarClienteAdmin();
  const { data, error } = await sb.from("lojas").insert({ nome, codigo: sortearCodigo(nome) }).select("id").single();
  conferir(error, "criar a loja");
  const { error: erroMarcas } = await sb.from("loja_marcas").insert(escolhidas.map((marca_id) => ({ loja_id: data!.id, marca_id })));
  if (erroMarcas) {
    await sb.from("lojas").delete().eq("id", data!.id); // não deixa uma loja sem marca no meio do caminho
    conferir(erroMarcas, "gravar as marcas");
  }
}

export async function salvarLoja(id: string, nomeBruto: string, marcas: string[]) {
  const lojas = await listarLojas(), loja = achar(lojas, id);
  const { nome, escolhidas } = await validar(nomeBruto, marcas, lojas, id);
  if (!loja.todasMarcas && !escolhidas.length) throw new ErroLoja("Escolha pelo menos uma marca. Para fechar o acesso, desative a loja.");
  const sb = criarClienteAdmin();
  if (!loja.todasMarcas) {
    // põe as novas antes de tirar as antigas: a loja nunca fica sem marca no meio do caminho
    const { error: erroPor } = await sb.from("loja_marcas").upsert(escolhidas.map((marca_id) => ({ loja_id: id, marca_id })));
    conferir(erroPor, "gravar as marcas");
    const tirar = loja.marcas.filter((m) => !escolhidas.includes(m));
    if (tirar.length) {
      const { error: erroTirar } = await sb.from("loja_marcas").delete().eq("loja_id", id).in("marca_id", tirar);
      conferir(erroTirar, "tirar as marcas");
    }
  }
  if (nome !== loja.nome) {
    const { error } = await sb.from("lojas").update({ nome }).eq("id", id); // o código fica: o link da loja não muda
    conferir(error, "gravar o nome");
  }
}

export async function trocarCodigo(id: string) {
  const loja = achar(await listarLojas(), id);
  const { error } = await criarClienteAdmin().from("lojas").update({ codigo: sortearCodigo(loja.nome) }).eq("id", id);
  conferir(error, "trocar o link");
}

export async function definirAtiva(id: string, ativa: boolean) {
  achar(await listarLojas(), id);
  const { error } = await criarClienteAdmin().from("lojas").update({ ativa }).eq("id", id);
  conferir(error, ativa ? "ativar a loja" : "desativar a loja");
}
