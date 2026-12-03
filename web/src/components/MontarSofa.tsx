"use client";

import { useMemo, useState } from "react";
import { strToU8, zipSync } from "fflate";
import type { ModuloTela, ProdutoTela } from "@/lib/tipos";
import { cmDe } from "@/lib/medidas";
import { MAX_UNIDADES, useComposicao, type Unidade } from "./Composicao";
import { useConfigurador } from "./Configurador";

const FORMATOS = [
  { formato: "dwg", titulo: "DWG" },
  { formato: "skp", titulo: "SKP" },
  { formato: "obj", titulo: "OBJ" },
  { formato: "fbx", titulo: "FBX" },
] as const;

// lado do braço depois de espelhar (o modelo vem com o braço de um lado)
const lado = (m: ModuloTela, u: Unidade) =>
  m.braco ? (u.espelho ? (m.braco === "esquerda" ? "direita" : "esquerda") : m.braco) : null;

const medidaTexto = (m: ModuloTela, u: Unidade) =>
  u.medida ? u.medida.rotulo.toLowerCase() : `${m.medidasCm.largura} x ${m.medidasCm.profundidade} x ${m.medidasCm.altura}`;

// Larguras da tabela para o resumo do cartão ("110 a 130 cm")
function faixa(m: ModuloTela) {
  const ls = [...new Set(m.medidasDisponiveis.map((o) => o.largura).filter((v): v is number => v != null))].sort((a, b) => a - b);
  if (!ls.length) return `${m.medidasCm.largura} cm`;
  return ls.length === 1 ? `${cmDe(ls[0])} cm` : `${cmDe(ls[0])} a ${cmDe(ls.at(-1)!)} cm`;
}

// Sofá modular: o arquiteto põe os módulos na cena, escolhe a largura de cada um, espelha o braço e baixa só os módulos
// usados (um arquivo por tipo de módulo + a lista da composição).
export default function MontarSofa({ produto }: { produto: ProdutoTela }) {
  const comp = useComposicao();
  const config = useConfigurador();
  const [baixando, setBaixando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const modulos = produto.modulos ?? [];
  const daCena = useMemo(
    () => (comp?.unidades ?? []).filter((u) => comp?.ehModulo(u.slug)),
    [comp],
  );
  // só na página do próprio sofá (um sofá combinado como item extra não monta)
  if (!comp || comp.principal.slug !== produto.slug || !modulos.length) return null;
  const porSlug = new Map(modulos.map((m) => [m.slug, m]));

  // linhas da lista: mesmo módulo, mesma medida e mesmo lado do braço juntos
  const linhas = new Map<string, { modulo: ModuloTela; medida: string; lado: string | null; qtd: number }>();
  for (const u of daCena) {
    const m = porSlug.get(u.slug);
    if (!m) continue;
    const l = lado(m, u), medida = medidaTexto(m, u);
    const k = `${m.slug}|${medida}|${l}`;
    const atual = linhas.get(k);
    if (atual) atual.qtd++;
    else linhas.set(k, { modulo: m, medida, lado: l, qtd: 1 });
  }
  const usados = [...new Set(daCena.map((u) => u.slug))].map((s) => porSlug.get(s)!).filter(Boolean);
  const formatos = FORMATOS.filter((f) => usados.length && usados.every((m) => m.arquivos.some((a) => a.formato === f.formato && a.url)));
  const cheio = comp.unidades.length >= MAX_UNIDADES;

  const textoLista = () => {
    const escolhas = config ? Object.values(config.escolhas).sort((a, b) => a.ordem - b.ordem) : [];
    const lin = [
      `${produto.nome}${produto.marca ? ` · ${produto.marca}` : ""}`,
      "Composição montada no Specifica",
      "",
      "Módulos (largura x profundidade x altura, cm)",
      ...[...linhas.values()].map((x) => `  ${x.qtd} × ${x.modulo.tipo} · ${x.medida}${x.lado ? ` · braço à ${x.lado}` : ""}`),
      "",
      ...(escolhas.length
        ? ["Acabamentos (cores aproximadas: confirme com a amostra física)", ...escolhas.map((e) => `  ${e.parte}: ${e.acabamento.nome}`), ""]
        : []),
      "Arquivos: um por tipo de módulo, na medida do modelo da fábrica. A largura de cada peça está na lista acima.",
      "Para o braço do outro lado, espelhe o módulo no seu projeto.",
    ];
    return lin.join("\r\n");
  };

  const baixar = async (formato: string) => {
    setBaixando(formato);
    setErro(null);
    try {
      const arquivos: Record<string, Uint8Array> = {};
      for (const m of usados) {
        const a = m.arquivos.find((x) => x.formato === formato && x.url);
        if (!a?.url) continue;
        const r = await fetch(a.url);
        if (!r.ok) throw new Error(String(r.status));
        const nome = new URL(a.url, location.href).searchParams.get("download") ?? `${m.slug}.${formato}`;
        arquivos[nome] = new Uint8Array(await r.arrayBuffer());
      }
      arquivos["lista-da-composicao.txt"] = strToU8(textoLista());
      // os arquivos já vêm compactados (SKP, FBX, ZIP do OBJ): só junta, sem comprimir de novo
      const zip = zipSync(arquivos, { level: 0 });
      const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${produto.slug}-modulos-${formato}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      setErro("Não foi possível preparar o arquivo. Tente de novo.");
    } finally {
      setBaixando(null);
    }
  };

  return (
    <section className="mt-8 rounded-3xl bg-linho px-5 py-6">
      <p className="text-[10px] uppercase tracking-[0.2em] text-cobre">Sofá modular</p>
      <h2 className="mt-1 text-xl font-light text-tinta">Montar sofá</h2>
      <p className="mt-2 text-xs leading-relaxed text-grafite">
        Adicione os módulos e arraste no 3D: eles se encaixam lado a lado. Toque num módulo para mudar a largura, espelhar o
        braço ou girar. O acabamento escolhido abaixo vale para todos.
      </p>

      <ul className="mt-5 grid grid-cols-2 gap-2">
        {modulos.map((m) => (
          <li key={m.slug}>
            <button
              type="button"
              onClick={() => comp.adicionarModulo(m.slug)}
              disabled={cheio || !m.glb}
              className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-white bg-white text-left transition hover:border-grafite/30 hover:shadow-sm disabled:opacity-50"
            >
              <span className="grid aspect-[4/3] w-full place-items-center bg-white">
                {m.miniatura ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.miniatura} alt="" loading="lazy" className="h-full w-full object-contain p-2" />
                ) : (
                  <span className="text-[11px] text-pedra">{m.tipo}</span>
                )}
              </span>
              <span className="flex flex-1 items-end justify-between gap-2 px-3 pb-3 pt-1">
                <span>
                  <span className="block text-xs font-medium leading-snug text-tinta">{m.tipo}</span>
                  <span className="mt-0.5 block text-[10px] text-pedra">{faixa(m)}</span>
                </span>
                <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-nevoa text-grafite transition group-hover:bg-grafite group-hover:text-white">
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M5 1v8M1 5h8" /></svg>
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {linhas.size > 0 && (
        <div className="mt-6">
          <div className="flex items-baseline justify-between">
            <p className="text-[10px] uppercase tracking-[0.18em] text-pedra">Na composição · {daCena.length} {daCena.length === 1 ? "módulo" : "módulos"}</p>
            <button type="button" onClick={() => daCena.forEach((u) => comp.remover(u.uid))} className="text-xs text-cobre">Limpar</button>
          </div>
          <ul className="mt-2 divide-y divide-white rounded-2xl bg-white/70 text-xs text-grafite">
            {[...linhas.values()].map((x) => (
              <li key={`${x.modulo.slug}|${x.medida}|${x.lado}`} className="flex gap-3 px-4 py-2.5">
                <span className="w-6 shrink-0 font-medium text-tinta">{x.qtd}×</span>
                <span className="min-w-0 flex-1">
                  {x.modulo.tipo}
                  <span className="block text-[10px] text-pedra">{x.medida} cm{x.lado ? ` · braço à ${x.lado}` : ""}</span>
                </span>
              </li>
            ))}
          </ul>

          <p className="mt-5 text-[10px] uppercase tracking-[0.18em] text-pedra">Baixar só os módulos usados</p>
          {formatos.length ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {formatos.map((f) => (
                <button
                  key={f.formato}
                  type="button"
                  onClick={() => baixar(f.formato)}
                  disabled={!!baixando}
                  className="inline-flex items-center gap-2 rounded-full bg-grafite px-4 py-2 text-xs font-medium text-white transition hover:bg-tinta disabled:opacity-60"
                >
                  {baixando === f.formato && <span className="h-3 w-3 animate-spin rounded-full border border-white/40 border-t-white" />}
                  {f.titulo}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-pedra">Arquivos dos módulos em breve.</p>
          )}
          {erro && <p role="alert" className="mt-2 text-xs text-cobre">{erro}</p>}
          <p className="mt-3 text-[11px] leading-relaxed text-pedra">
            Um ZIP com um arquivo de cada tipo de módulo (na medida do modelo da fábrica) e a lista da composição, com a largura e
            o lado do braço de cada peça.
          </p>
        </div>
      )}
    </section>
  );
}
