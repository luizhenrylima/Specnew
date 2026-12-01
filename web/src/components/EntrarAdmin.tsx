"use client";

import { useActionState, useState } from "react";
import { acaoEntrar } from "@/app/admin/acoes";
import { Logo } from "./Logo";

const campo = "mt-2 w-full rounded-xl border border-nevoa bg-white px-4 py-3 text-base text-tinta outline-none transition focus:border-grafite/40 sm:text-sm";

export function EntrarAdmin() {
  const [email, setEmail] = useState(""); // continua preenchido depois de um erro
  const [resposta, entrar, aguardando] = useActionState(acaoEntrar, { erro: null });
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6 py-12">
      <Logo className="h-9 self-start text-grafite" />
      <h1 className="mt-8 text-2xl font-light text-tinta">Gerenciar lojas</h1>
      <p className="mt-1 text-sm font-light text-pedra">Acesso só para a Specifica.</p>
      <form action={entrar} className="mt-8 space-y-5">
        <label className="block text-xs text-grafite">
          E-mail
          <input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required className={campo} />
        </label>
        <label className="block text-xs text-grafite">
          Senha
          <input name="senha" type="password" autoComplete="current-password" required className={campo} />
        </label>
        {resposta.erro && <p role="alert" className="text-sm text-red-700">{resposta.erro}</p>}
        <button disabled={aguardando} className="w-full rounded-full bg-grafite px-5 py-3 text-sm text-white transition hover:bg-tinta disabled:opacity-50">
          {aguardando ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </main>
  );
}
