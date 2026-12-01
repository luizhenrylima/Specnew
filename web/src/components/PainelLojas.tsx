"use client";

import { useEffect, useState, useTransition } from "react";
import { acaoCriar, acaoDefinirAtiva, acaoSair, acaoSalvar, acaoTrocarCodigo, type Resposta } from "@/app/admin/acoes";
import type { LojaAdmin, MarcaAdmin } from "@/lib/lojas-admin";
import { Logo } from "./Logo";

const campo = "w-full rounded-xl border border-nevoa bg-white px-4 py-2.5 text-base text-tinta outline-none transition focus:border-grafite/40 sm:text-sm";
const botaoCheio = "rounded-full bg-grafite px-5 py-2.5 text-sm text-white transition hover:bg-tinta disabled:opacity-40";
const botaoLeve = "rounded-full border border-nevoa px-4 py-2 text-xs text-grafite transition hover:border-grafite/40 disabled:opacity-40";

// Executa uma ação do servidor guardando o erro, se houver.
function useAcao() {
  const [aguardando, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const rodar = (acao: () => Promise<Resposta>, aoDarCerto?: () => void) =>
    iniciar(async () => {
      setErro(null);
      try {
        const r = await acao();
        if (r?.erro) setErro(r.erro);
        else aoDarCerto?.();
      } catch {
        setErro("Sem resposta do servidor. Atualize a página e confira antes de tentar de novo.");
      }
    });
  return { aguardando, erro, rodar };
}

function EscolhaMarcas({ marcas, escolhidas, mudar }: { marcas: MarcaAdmin[]; escolhidas: string[]; mudar: (ids: string[]) => void }) {
  return (
    <div role="group" aria-label="Marcas da loja" className="flex flex-wrap gap-2">
      {marcas.map((m) => {
        const tem = escolhidas.includes(m.id);
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={tem}
            onClick={() => mudar(tem ? escolhidas.filter((x) => x !== m.id) : [...escolhidas, m.id])}
            className={`rounded-full px-4 py-2 text-xs transition ${tem ? "bg-grafite text-white" : "bg-nevoa text-grafite hover:bg-[#e4e4e4]"}`}
          >
            {tem ? "✓ " : ""}{m.nome}{m.ativa ? "" : " (marca inativa)"}
          </button>
        );
      })}
    </div>
  );
}

function NovaLoja({ marcas, fechar }: { marcas: MarcaAdmin[]; fechar: () => void }) {
  const [nome, setNome] = useState("");
  const [escolhidas, setEscolhidas] = useState<string[]>([]);
  const { aguardando, erro, rodar } = useAcao();
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); rodar(() => acaoCriar(nome, escolhidas), fechar); }}
      className="mt-6 rounded-2xl border border-nevoa bg-linho p-5"
    >
      <label className="block text-xs text-grafite">
        Nome da loja
        <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} autoFocus className={`mt-2 ${campo}`} />
      </label>
      <p className="mb-2 mt-5 text-xs text-grafite">Marcas que ela vende</p>
      <EscolhaMarcas marcas={marcas} escolhidas={escolhidas} mudar={setEscolhidas} />
      {erro && <p role="alert" className="mt-4 text-sm text-red-700">{erro}</p>}
      <div className="mt-5 flex gap-2">
        <button disabled={aguardando || !nome.trim() || !escolhidas.length} className={botaoCheio}>{aguardando ? "Criando…" : "Criar loja"}</button>
        <button type="button" onClick={fechar} className="px-3 text-sm text-pedra hover:text-grafite">Cancelar</button>
      </div>
    </form>
  );
}

function CartaoLoja({ loja, marcas, site }: { loja: LojaAdmin; marcas: MarcaAdmin[]; site: string }) {
  const [nome, setNome] = useState(loja.nome);
  const [escolhidas, setEscolhidas] = useState(loja.marcas);
  const [confirmar, setConfirmar] = useState<"codigo" | "desativar" | null>(null);
  const [copiado, setCopiado] = useState(false);
  const { aguardando, erro, rodar } = useAcao();
  const link = `${site}/${loja.codigo}`;

  // depois de gravar, o servidor manda a versão nova: a tela passa a mostrar ela
  const gravadas = [...loja.marcas].sort().join();
  useEffect(() => { setNome(loja.nome); setEscolhidas(gravadas ? gravadas.split(",") : []); }, [loja.nome, gravadas]);
  const mudou = nome.trim() !== loja.nome || (!loja.todasMarcas && [...escolhidas].sort().join() !== gravadas);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      window.prompt("Copie o link:", link);
    }
  };

  return (
    <li className="rounded-2xl border border-nevoa p-5">
      <div className="flex items-center gap-3">
        <input
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={60}
          aria-label={`Nome da loja ${loja.nome}`}
          className="-mx-2 min-w-0 flex-1 rounded-lg border border-transparent px-2 py-1 text-lg text-tinta outline-none transition hover:border-nevoa focus:border-grafite/40"
        />
        <span className={`shrink-0 rounded-full px-3 py-1 text-[11px] ${loja.ativa ? "bg-emerald-50 text-emerald-800" : "bg-nevoa text-pedra"}`}>
          {loja.ativa ? "Ativa" : "Desativada"}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <code className={`min-w-0 flex-1 basis-60 truncate rounded-xl bg-linho px-4 py-2.5 font-sans text-xs ${loja.ativa ? "text-grafite" : "text-pedra line-through"}`} title={link}>{link}</code>
        <button type="button" onClick={copiar} className={botaoLeve}>{copiado ? "Copiado ✓" : "Copiar link"}</button>
        {loja.ativa && <a href={link} target="_blank" rel="noreferrer" className={botaoLeve}>Abrir</a>}
      </div>

      <div className="mt-5">
        {loja.todasMarcas ? (
          <p className="text-xs text-pedra">Vê todas as marcas e as telas de revisão. Não repasse este link.</p>
        ) : (
          <EscolhaMarcas marcas={marcas} escolhidas={escolhidas} mudar={setEscolhidas} />
        )}
      </div>

      {erro && <p role="alert" className="mt-4 text-sm text-red-700">{erro}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-nevoa pt-4">
        {mudou ? (
          <>
            <button
              type="button"
              disabled={aguardando || !nome.trim() || (!loja.todasMarcas && !escolhidas.length)}
              onClick={() => rodar(() => acaoSalvar(loja.id, nome, escolhidas))}
              className={botaoCheio}
            >
              {aguardando ? "Salvando…" : "Salvar"}
            </button>
            <button type="button" onClick={() => { setNome(loja.nome); setEscolhidas(loja.marcas); }} className="px-3 text-sm text-pedra hover:text-grafite">Desfazer</button>
            {!loja.todasMarcas && !escolhidas.length && <span className="text-xs text-pedra">Escolha pelo menos uma marca.</span>}
          </>
        ) : confirmar ? (
          <>
            <p className="w-full text-sm text-grafite">
              {confirmar === "codigo"
                ? `O link atual da ${loja.nome} para de abrir, inclusive nos catálogos. Gerar outro?`
                : `O link da ${loja.nome} para de abrir até você reativar. Desativar?`}
            </p>
            <button
              type="button"
              disabled={aguardando}
              onClick={() => rodar(() => (confirmar === "codigo" ? acaoTrocarCodigo(loja.id) : acaoDefinirAtiva(loja.id, false)), () => setConfirmar(null))}
              className={botaoCheio}
            >
              {aguardando ? "Gravando…" : confirmar === "codigo" ? "Gerar outro link" : "Desativar"}
            </button>
            <button type="button" onClick={() => setConfirmar(null)} className="px-3 text-sm text-pedra hover:text-grafite">Cancelar</button>
          </>
        ) : (
          <>
            {loja.ativa && !loja.todasMarcas && <a href={`/admin/links/${loja.id}`} className={botaoLeve}>Baixar links dos produtos</a>}
            <button type="button" disabled={aguardando} onClick={() => setConfirmar("codigo")} className={botaoLeve}>Gerar outro link</button>
            {loja.ativa ? (
              <button type="button" disabled={aguardando} onClick={() => setConfirmar("desativar")} className={botaoLeve}>Desativar</button>
            ) : (
              <button type="button" disabled={aguardando} onClick={() => rodar(() => acaoDefinirAtiva(loja.id, true))} className={botaoLeve}>
                {aguardando ? "Ativando…" : "Ativar"}
              </button>
            )}
          </>
        )}
      </div>
    </li>
  );
}

export function PainelLojas({ lojas, marcas, site, email }: { lojas: LojaAdmin[]; marcas: MarcaAdmin[]; site: string; email: string }) {
  const [criando, setCriando] = useState(false);
  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <header className="flex items-center justify-between gap-4">
        <Logo className="h-8 shrink-0 text-grafite" />
        <form action={acaoSair} className="flex min-w-0 items-center gap-3">
          <span className="hidden truncate text-xs text-pedra sm:block">{email}</span>
          <button className="shrink-0 text-xs text-grafite underline-offset-4 hover:underline">Sair</button>
        </form>
      </header>

      <div className="mt-10 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-light text-tinta">Lojas</h1>
          <p className="mt-1 text-sm font-light text-pedra">Cada loja só vê as marcas escolhidas aqui.</p>
        </div>
        {!criando && <button type="button" onClick={() => setCriando(true)} className={`${botaoCheio} shrink-0`}>Nova loja</button>}
      </div>

      {criando && <NovaLoja marcas={marcas} fechar={() => setCriando(false)} />}

      {lojas.length ? (
        <ul className="mt-6 space-y-4">
          {lojas.map((l) => <CartaoLoja key={l.id} loja={l} marcas={marcas} site={site} />)}
        </ul>
      ) : (
        <p className="mt-10 text-sm text-pedra">Nenhuma loja cadastrada.</p>
      )}
    </main>
  );
}
