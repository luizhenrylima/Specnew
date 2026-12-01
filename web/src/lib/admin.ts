import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { criarClienteAdmin, criarClientePublico } from "@/lib/supabase/server";

// Acesso à tela /admin. O usuário e a senha ficam no Supabase Auth; só entra quem tem specifica_admin no app_metadata,
// que apenas o servidor grava (web/scripts/admin.mjs). Criar conta no Supabase não dá acesso.
const COOKIE = "specifica_admin";
const HORAS = 12;

function assinar(texto: string) {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada");
  const chave = createHmac("sha256", base).update("sessao da tela /admin").digest();
  return createHmac("sha256", chave).update(texto).digest("base64url");
}

function lerSessao(valor: string | undefined): string | null {
  const [corpo, assinatura, sobra] = (valor ?? "").split(".");
  if (!corpo || !assinatura || sobra !== undefined) return null;
  const a = Buffer.from(assinatura), b = Buffer.from(assinar(corpo));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const { id, ate } = JSON.parse(Buffer.from(corpo, "base64url").toString()) as { id: string; ate: number };
  return Date.now() < ate ? id : null;
}

export type Admin = { id: string; email: string };

// Confere a sessão no Supabase a cada pedido: tirar a autorização ou bloquear o usuário vale na hora.
export const adminAtual = cache(async (): Promise<Admin | null> => {
  const id = lerSessao((await cookies()).get(COOKIE)?.value);
  if (!id) return null;
  const { data, error } = await criarClienteAdmin().auth.admin.getUserById(id);
  if (error) {
    if (error.status === 404) return null;
    throw new Error(`Erro ao conferir o acesso: ${error.message}`);
  }
  // banned_until vem do Supabase, mas falta no tipo da biblioteca
  const ate = (data.user as { banned_until?: string }).banned_until;
  const bloqueado = !!ate && new Date(ate).getTime() > Date.now();
  if (data.user.app_metadata?.specifica_admin !== true || bloqueado) return null;
  return { id, email: data.user.email ?? "" };
});

// Endereço do site aberto, para montar os links das lojas.
export async function enderecoSite() {
  const h = await headers();
  const host = h.get("host") ?? "specnew.vercel.app";
  return `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
}

// Tentativas erradas por endereço de internet. Fica na memória do servidor: segura tentativas em série, além do limite do Supabase.
const erros = new Map<string, number[]>();
const JANELA = 15 * 60_000, MAXIMO = 6;

export async function entrarAdmin(email: string, senha: string): Promise<string | null> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const agora = Date.now();
  if (erros.size > 5000) erros.clear();
  const recentes = (erros.get(ip) ?? []).filter((t) => agora - t < JANELA);
  if (recentes.length >= MAXIMO) return "Muitas tentativas. Espere 15 minutos e tente de novo.";

  const supabase = criarClientePublico();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (error || !data.user) {
    if (error && error.status !== undefined && error.status >= 500) return "O login está fora do ar agora. Tente de novo em alguns minutos.";
    if (error?.status === 429) return "Muitas tentativas. Espere alguns minutos e tente de novo.";
    if (error?.code === "email_not_confirmed") return "Este e-mail ainda não foi confirmado no Supabase.";
    erros.set(ip, [...recentes, agora]);
    return "E-mail ou senha não conferem.";
  }
  // a sessão do Supabase não é usada: só o cookie próprio, que o navegador não consegue ler
  await supabase.auth.signOut({ scope: "local" });
  if (data.user.app_metadata?.specifica_admin !== true) return "Este usuário ainda não foi autorizado a gerenciar as lojas.";

  erros.delete(ip);
  const corpo = Buffer.from(JSON.stringify({ id: data.user.id, ate: agora + HORAS * 3_600_000 })).toString("base64url");
  (await cookies()).set(COOKIE, `${corpo}.${assinar(corpo)}`, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/admin", maxAge: HORAS * 3600,
  });
  return null;
}

export async function sairAdmin() {
  (await cookies()).set(COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/admin", maxAge: 0 });
}
