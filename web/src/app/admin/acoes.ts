"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminAtual, entrarAdmin, sairAdmin } from "@/lib/admin";
import { criarLoja, definirAtiva, ErroLoja, salvarLoja, trocarCodigo } from "@/lib/lojas-admin";

export type Resposta = { erro: string | null };

// Toda ação pode ser chamada direto por quem souber o endereço: por isso cada uma confere o administrador.
async function comoAdmin(fazer: () => Promise<void>): Promise<Resposta> {
  if (!(await adminAtual())) redirect("/admin");
  try {
    await fazer();
  } catch (e) {
    if (e instanceof ErroLoja) return { erro: e.message };
    console.error(e);
    return { erro: "Não foi possível gravar. Atualize a página e confira antes de tentar de novo." };
  }
  revalidatePath("/admin");
  return { erro: null };
}

const texto = (v: unknown) => (typeof v === "string" ? v : "");
const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export async function acaoEntrar(_: Resposta, form: FormData): Promise<Resposta> {
  const email = texto(form.get("email")).trim(), senha = texto(form.get("senha"));
  if (!email || !senha) return { erro: "Preencha o e-mail e a senha." };
  const erro = await entrarAdmin(email, senha);
  if (erro) return { erro };
  redirect("/admin");
}

export async function acaoSair() {
  await sairAdmin();
  redirect("/admin");
}

export async function acaoCriar(nome: string, marcas: string[]) {
  return comoAdmin(() => criarLoja(texto(nome), lista(marcas)));
}

export async function acaoSalvar(id: string, nome: string, marcas: string[]) {
  return comoAdmin(() => salvarLoja(texto(id), texto(nome), lista(marcas)));
}

export async function acaoTrocarCodigo(id: string) {
  return comoAdmin(() => trocarCodigo(texto(id)));
}

export async function acaoDefinirAtiva(id: string, ativa: boolean) {
  return comoAdmin(() => definirAtiva(texto(id), ativa === true));
}
