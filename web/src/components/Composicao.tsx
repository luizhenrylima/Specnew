"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ItemLista, ModuloTela, OpcaoMedida, ProdutoTela } from "@/lib/tipos";
import { categoriasSugeridas, type Posicao } from "@/lib/posicionamento";
import { Configurador, useConfigurador, type AcabamentoVisual } from "./Configurador";
import PainelOpcoes from "./PainelOpcoes";
import MontarSofa from "./MontarSofa";

// Um item colocado na cena ao lado do produto da página. pos nula = o visualizador escolhe o lugar ao carregar o modelo.
// Módulo de sofá: espelho = braço do outro lado; medida = largura da tabela escolhida para esta peça (null = a do modelo).
// giro: o da peça de onde foi duplicada, usado enquanto pos é nula.
export type Unidade = { uid: string; slug: string; pos: Posicao | null; giro?: number; espelho?: boolean; medida?: OpcaoMedida | null };

// uid do próprio produto da página: também pode ser selecionado, girado e arrastado (não sai da cena nem entra em unidades)
export const PRINCIPAL = "principal";

export const MAX_UNIDADES = 16;

type Ctx = {
  loja: string | null;                                            // sem loja não há "Combinar" (só a montagem do sofá)
  principal: { slug: string; nome: string; categoria: string | null };
  modulos: ModuloTela[];                                          // peças do sofá modular da página
  ehModulo: (slug: string) => boolean;
  adicionarModulo: (slug: string) => void;
  espelhar: (uid: string) => void;
  medirUnidade: (uid: string, medida: OpcaoMedida | null) => void;
  produtos: Record<string, ProdutoTela>;                          // itens combinados, por slug
  unidades: Unidade[];
  posPrincipal: Posicao;                                          // onde está o produto da página
  selecionada: string | null;                                     // uid da unidade marcada na cena
  ativo: string;                                                  // slug do produto aberto no painel
  materiais: Record<string, Record<string, AcabamentoVisual>>;    // slug -> material do GLB -> acabamento
  medidas: Record<string, OpcaoMedida | null>;                    // slug -> medida que o 3D mostra (null = a do modelo)
  abrirLista: (trocar?: string) => void;                          // trocar = slug que vai ser substituído
  duplicar: (uid: string) => void;
  duplicarPrincipal: () => void;                                  // põe uma cópia do produto da página ao lado
  remover: (uid: string) => void;
  posicionar: (uid: string, pos: Posicao) => void;
  selecionar: (uid: string | null) => void;
  mostrar: (slug: string) => void;
  publicar: (slug: string, porMaterial: Record<string, AcabamentoVisual>, medida: OpcaoMedida | null) => void;
};

const Contexto = createContext<Ctx | null>(null);

// null = página sem loja (link antigo do catálogo): o visualizador funciona como antes, sem combinar.
export function useComposicao() {
  return useContext(Contexto);
}

let contador = 0;

const SEM_MODULOS: ModuloTela[] = [];

// Guarda os itens combinados (link de uma loja: a lista e cada item vêm do servidor da loja) e os módulos do sofá montado.
// principal: o produto da página completo; a cópia dele (Duplicar) entra na cena como um item, com o mesmo modelo.
export function Composicao({ loja, principal, modulos = SEM_MODULOS, children }: {
  loja?: string;
  principal: ProdutoTela;
  modulos?: ModuloTela[];
  children: ReactNode;
}) {
  const [produtos, setProdutos] = useState<Record<string, ProdutoTela>>(() => ({
    ...Object.fromEntries(modulos.map((m) => [m.slug, m])),
    [principal.slug]: principal,
  }));
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [posPrincipal, setPosPrincipal] = useState<Posicao>({ x: 0, z: 0, giro: 0 });
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [ativo, setAtivo] = useState(principal.slug);
  const [materiais, setMateriais] = useState<Ctx["materiais"]>({});
  const [medidas, setMedidas] = useState<Ctx["medidas"]>({});
  const [lista, setLista] = useState<{ aberta: boolean; trocar?: string }>({ aberta: false });

  const posicionar = useCallback((uid: string, pos: Posicao) => {
    if (uid === PRINCIPAL) setPosPrincipal(pos);
    else setUnidades((u) => u.map((x) => (x.uid === uid ? { ...x, pos } : x)));
  }, []);
  const publicar = useCallback<Ctx["publicar"]>((slug, porMaterial, medida) => {
    setMateriais((m) => (m[slug] === porMaterial ? m : { ...m, [slug]: porMaterial }));
    setMedidas((m) => (m[slug] === medida ? m : { ...m, [slug]: medida }));
  }, []);
  const abrirLista = useCallback((trocar?: string) => setLista({ aberta: true, trocar }), []);
  const fecharLista = useCallback(() => setLista((l) => ({ ...l, aberta: false })), []);
  const selecionar = useCallback((uid: string | null) => setSelecionada(uid), []);
  const mostrar = useCallback((slug: string) => setAtivo(slug), []);
  const slugsModulos = useMemo(() => new Set(modulos.map((m) => m.slug)), [modulos]);
  const ehModulo = useCallback((slug: string) => slugsModulos.has(slug), [slugsModulos]);
  const adicionarModulo = useCallback((slug: string) => {
    const uid = `u${++contador}`;
    setUnidades((u) => (u.length >= MAX_UNIDADES ? u : [...u, { uid, slug, pos: null, espelho: false, medida: null }]));
    setSelecionada(uid);
  }, []);
  const espelhar = useCallback((uid: string) => {
    setUnidades((u) => u.map((x) => (x.uid === uid ? { ...x, espelho: !x.espelho } : x)));
  }, []);
  const medirUnidade = useCallback((uid: string, medida: OpcaoMedida | null) => {
    setUnidades((u) => u.map((x) => (x.uid === uid ? { ...x, medida } : x)));
  }, []);

  // tira da cena o que não é mais usado por nenhuma unidade (e volta o painel para o produto da página);
  // módulo não tem painel próprio: o acabamento é o do sofá
  const usados = useMemo(() => new Set(unidades.map((u) => u.slug)), [unidades]);
  const painel = usados.has(ativo) && !slugsModulos.has(ativo) ? ativo : principal.slug;
  const ctxPrincipal = useMemo(() => ({ slug: principal.slug, nome: principal.nome, categoria: principal.categoria }), [principal]);

  const escolher = (p: ProdutoTela) => {
    setProdutos((x) => ({ ...x, [p.slug]: p }));
    const trocar = lista.trocar;
    if (trocar) {
      // trocar experimenta outra opção no lugar: todas as cópias do item antigo viram o novo, onde estavam
      setUnidades((u) => u.map((x) => (x.slug === trocar ? { ...x, slug: p.slug } : x)));
    } else {
      const uid = `u${++contador}`;
      setUnidades((u) => (u.length >= MAX_UNIDADES ? u : [...u, { uid, slug: p.slug, pos: null }]));
      setSelecionada(uid);
    }
    setAtivo(p.slug);
    fecharLista();
  };
  const duplicar = (uid: string) => {
    const u = unidades.find((x) => x.uid === uid);
    if (!u || unidades.length >= MAX_UNIDADES) return;
    const novo = `u${++contador}`;
    setUnidades((x) => [...x, { uid: novo, slug: u.slug, pos: null, giro: u.pos?.giro, espelho: u.espelho, medida: u.medida }]);
    setSelecionada(novo);
  };
  // a cópia segue o acabamento e a medida do painel do produto da página (não ganha aba própria)
  const duplicarPrincipal = () => {
    if (unidades.length >= MAX_UNIDADES) return;
    const uid = `u${++contador}`;
    setUnidades((x) => [...x, { uid, slug: principal.slug, pos: null, giro: posPrincipal.giro }]);
    setSelecionada(uid);
  };
  const remover = (uid: string) => {
    setUnidades((u) => u.filter((x) => x.uid !== uid));
    setSelecionada((s) => (s === uid ? null : s));
  };

  return (
    <Contexto.Provider
      value={{ loja: loja ?? null, principal: ctxPrincipal, modulos, ehModulo, adicionarModulo, espelhar, medirUnidade,
        produtos, unidades, posPrincipal, selecionada, ativo: painel, materiais, medidas, abrirLista, duplicar, duplicarPrincipal, remover, posicionar, selecionar, mostrar, publicar }}
    >
      {children}
      {loja && (
        <ListaItens
          loja={loja}
          principal={ctxPrincipal}
          aberta={lista.aberta}
          trocar={lista.trocar ? produtos[lista.trocar]?.nome : undefined}
          jaEstao={usados}
          fechar={fecharLista}
          escolher={escolher}
        />
      )}
    </Contexto.Provider>
  );
}

// Painel lateral com uma aba por produto da cena; sem itens combinados, mostra só o produto da página.
export function PainelComposicao({ children }: { children: ReactNode }) {
  const c = useComposicao();
  const extras = c ? [...new Set(c.unidades.map((u) => u.slug))].filter((s) => !c.ehModulo(s) && s !== c.principal.slug).map((s) => c.produtos[s]).filter(Boolean) : [];
  if (!c) return <>{children}</>;
  const abas = [{ slug: c.principal.slug, nome: c.principal.nome }, ...extras];
  return (
    <>
      {extras.length > 0 && (
        <div role="tablist" aria-label="Itens da composição" className="-mx-1 mb-6 flex gap-1 overflow-x-auto px-1 pb-1">
          {abas.map((a) => (
            <button
              key={a.slug}
              role="tab"
              aria-selected={c.ativo === a.slug}
              onClick={() => c.mostrar(a.slug)}
              className={`shrink-0 rounded-full px-4 py-2 text-xs transition ${c.ativo === a.slug ? "bg-grafite text-white" : "bg-nevoa text-grafite hover:bg-[#e4e4e4]"}`}
            >
              {a.nome}
            </button>
          ))}
        </div>
      )}
      <div hidden={c.ativo !== c.principal.slug}>{children}</div>
      {extras.map((p) => (
        <div key={p.slug} hidden={c.ativo !== p.slug}>
          <PainelExtra produto={p} />
        </div>
      ))}
    </>
  );
}

function PainelExtra({ produto }: { produto: ProdutoTela }) {
  const partes = useMemo(() => produto.partes.map((x) => ({ rotulo: x.rotulo, materiais: x.materiais ?? [] })), [produto]);
  return (
    <Configurador partes={partes}>
      <PublicarMateriais slug={produto.slug} />
      <FichaProduto produto={produto} />
    </Configurador>
  );
}

function PublicarMateriais({ slug }: { slug: string }) {
  const publicar = useComposicao()?.publicar;
  const config = useConfigurador();
  const porMaterial = config?.porMaterial, medida = config?.medida ?? null;
  useEffect(() => {
    if (porMaterial) publicar?.(slug, porMaterial, medida);
  }, [slug, porMaterial, medida, publicar]);
  return null;
}

// Título, descrição e opções de um produto: igual para o item da página e para os combinados.
export function FichaProduto({ produto: p }: { produto: ProdutoTela }) {
  return (
    <>
      <p className="text-[11px] uppercase tracking-[0.25em] text-cobre">{[p.marca, p.categoria].filter(Boolean).join(" · ")}</p>
      <h1 className="mt-3 text-4xl font-extralight leading-tight tracking-tight text-tinta">{p.nome}</h1>
      {p.referencia && <p className="mt-2 text-xs tracking-wider text-pedra">Ref. {p.referencia}</p>}
      {p.descricao && <p className="mt-6 text-sm font-light leading-relaxed text-grafite">{p.descricao}</p>}
      {!!p.modulos?.length && <MontarSofa produto={p} />}
      <div className="mt-8 border-t border-nevoa">
        <PainelOpcoes
          medidasCm={p.medidasCm}
          medidasMm={p.medidasMm}
          medidasDisponiveis={p.medidasDisponiveis}
          partes={p.partes}
          dados={p.dados}
          notas={p.notas}
          especificacoes={p.especificacoes}
        />
      </div>
    </>
  );
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Filtro que junta as categorias sugeridas para o item aberto (ex.: sofá -> poltronas, mesas de centro e laterais, pufes).
const SUGERIDOS = "__sugeridos";
// a mesma peça vem com dois nomes no banco: um filtro só
const rotulo = (c: string) => (c === "Pufe" ? "Puff" : c);

// Gaveta "Combinar com": só as marcas da loja, com busca e filtro por marca e categoria.
function ListaItens({ loja, principal, aberta, trocar, jaEstao, fechar, escolher }: {
  loja: string;
  principal: { slug: string; categoria: string | null };
  aberta: boolean;
  trocar?: string;
  jaEstao: Set<string>;
  fechar: () => void;
  escolher: (p: ProdutoTela) => void;
}) {
  const [itens, setItens] = useState<ItemLista[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [marca, setMarca] = useState<string | null>(null);
  const [categoria, setCategoria] = useState<string | null>(null);

  useEffect(() => {
    if (!aberta || itens) return;
    let vivo = true;
    setErro(null);
    fetch(`/${loja}/itens`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: ItemLista[]) => {
        if (!vivo) return;
        const outros = d.filter((i) => i.slug !== principal.slug);
        setItens(outros);
        // começa nas categorias que mais combinam (ex.: sofá -> poltronas e mesas), se a loja tiver alguma
        setCategoria(categoriasSugeridas(principal.categoria).some((c) => outros.some((i) => i.categoria === c)) ? SUGERIDOS : null);
      })
      .catch(() => vivo && setErro("Não foi possível carregar a lista."));
    return () => { vivo = false; };
  }, [aberta, itens, loja, principal.slug, principal.categoria]);

  useEffect(() => {
    if (!aberta) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && fechar();
    document.addEventListener("keydown", tecla);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", tecla);
      document.body.style.overflow = "";
    };
  }, [aberta, fechar]);

  const marcas = useMemo(() => [...new Set((itens ?? []).map((i) => i.marca))].sort((a, b) => a.localeCompare(b, "pt-BR")), [itens]);
  const daMarca = useMemo(() => (itens ?? []).filter((i) => !marca || i.marca === marca), [itens, marca]);
  const categorias = useMemo(() => {
    const total = new Map<string, number>();
    for (const i of daMarca) total.set(i.categoria, (total.get(i.categoria) ?? 0) + 1);
    const sugeridas = categoriasSugeridas(principal.categoria);
    const peso = (c: string) => (sugeridas.includes(c) ? sugeridas.indexOf(c) : 99);
    return [...total].sort(([a], [b]) => peso(a) - peso(b) || a.localeCompare(b, "pt-BR"));
  }, [daMarca, principal.categoria]);
  const sugeridas = useMemo(() => categoriasSugeridas(principal.categoria), [principal.categoria]);
  // atalhos: as categorias sugeridas que a loja (ou a marca filtrada) tem, na ordem da sugestão
  const atalhos = useMemo(
    () => [...new Set(sugeridas.filter((s) => categorias.some(([c]) => c === s)).map(rotulo))],
    [sugeridas, categorias],
  );
  // categoria marcada que não existe na marca filtrada não esconde a lista toda
  const categoriaAtiva =
    categoria === SUGERIDOS ? (atalhos.length ? SUGERIDOS : null) : categorias.some(([c]) => rotulo(c) === rotulo(categoria ?? "")) ? categoria : null;
  const visiveis = useMemo(() => {
    const termos = semAcento(busca).split(/\s+/).filter(Boolean);
    // quem busca pelo nome procura na loja toda, não só na categoria marcada
    if (termos.length) return daMarca.filter((i) => termos.every((t) => semAcento(`${i.nome} ${i.categoria} ${i.marca}`).includes(t)));
    if (categoriaAtiva === SUGERIDOS) {
      const ordem = (c: string) => atalhos.indexOf(rotulo(c));
      return daMarca.filter((i) => ordem(i.categoria) >= 0).sort((a, b) => ordem(a.categoria) - ordem(b.categoria));
    }
    return daMarca.filter((i) => !categoriaAtiva || rotulo(i.categoria) === rotulo(categoriaAtiva));
  }, [daMarca, categoriaAtiva, busca, atalhos]);
  const totalSugeridos = daMarca.filter((i) => atalhos.includes(rotulo(i.categoria))).length;

  const abrir = async (slug: string) => {
    setAbrindo(slug);
    setErro(null);
    try {
      const r = await fetch(`/${loja}/itens/${encodeURIComponent(slug)}`);
      if (!r.ok) throw new Error(String(r.status));
      escolher(await r.json());
    } catch {
      setErro("Não foi possível abrir este item.");
    } finally {
      setAbrindo(null);
    }
  };

  const chip = (ativo: boolean) =>
    `shrink-0 rounded-full px-3.5 py-1.5 text-xs transition ${ativo ? "bg-grafite text-white" : "bg-nevoa text-grafite hover:bg-[#e4e4e4]"}`;

  return (
    <>
      <div
        className={`fixed inset-0 z-40 bg-black/30 transition-opacity duration-300 ${aberta ? "opacity-100" : "pointer-events-none opacity-0"}`}
        onClick={fechar}
        aria-hidden
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Combinar com outro item"
        aria-hidden={!aberta}
        inert={!aberta}
        className={`fixed z-50 flex flex-col bg-white transition-[transform,visibility] duration-300 ease-out
          inset-x-0 bottom-0 h-[88vh] rounded-t-3xl
          sm:inset-y-0 sm:left-auto sm:right-0 sm:h-auto sm:w-[460px] sm:rounded-none
          ${aberta ? "visible translate-x-0 translate-y-0 shadow-2xl" : "invisible translate-y-full sm:translate-x-full sm:translate-y-0"}`}
      >
        <header className="border-b border-nevoa px-6 pb-4 pt-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-pedra">{trocar ? "Trocar" : "Combinar"}</p>
              <h2 className="mt-1 text-xl font-light text-tinta">{trocar ?? "Escolha outro item"}</h2>
            </div>
            <button
              type="button"
              onClick={fechar}
              aria-label="Fechar"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-nevoa text-grafite transition hover:bg-nevoa"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="1.4" aria-hidden><path d="M1 1l10 10M11 1L1 11" /></svg>
            </button>
          </div>
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome"
            aria-label="Buscar por nome"
            className="mt-4 w-full rounded-full border border-nevoa px-4 py-2.5 text-sm text-tinta outline-none placeholder:text-pedra focus:border-grafite/40"
          />
          {marcas.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-1">
              <button className={chip(!marca)} aria-pressed={!marca} onClick={() => setMarca(null)}>Todas as marcas</button>
              {marcas.map((m) => (
                <button key={m} className={chip(marca === m)} aria-pressed={marca === m} onClick={() => setMarca(m)}>{m}</button>
              ))}
            </div>
          )}
          {atalhos.length > 0 && (
            <div className="mt-3 flex gap-1 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Categorias sugeridas">
              <button className={`${chip(categoriaAtiva === SUGERIDOS)} disabled:opacity-40`} aria-pressed={categoriaAtiva === SUGERIDOS} disabled={!!busca.trim()} onClick={() => setCategoria(SUGERIDOS)}>
                Sugeridos
              </button>
              {atalhos.map((a) => {
                const ativo = categoriaAtiva !== SUGERIDOS && categoriaAtiva != null && rotulo(categoriaAtiva) === a;
                return (
                  <button key={a} className={`${chip(ativo)} disabled:opacity-40`} aria-pressed={ativo} disabled={!!busca.trim()} onClick={() => setCategoria(a)}>{a}</button>
                );
              })}
            </div>
          )}
          {categorias.length > 1 && (
            <select
              value={categoriaAtiva ?? ""}
              onChange={(e) => setCategoria(e.target.value || null)}
              aria-label="Categoria"
              disabled={!!busca.trim()}
              className="mt-3 w-full rounded-full border border-nevoa bg-white px-4 py-2.5 text-sm text-tinta outline-none focus:border-grafite/40 disabled:text-pedra"
            >
              <option value="">Todas as categorias · {daMarca.length}</option>
              {atalhos.length > 0 && <option value={SUGERIDOS}>Sugeridos · {totalSugeridos}</option>}
              {categorias.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}
            </select>
          )}
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {erro && <p role="alert" className="mb-4 text-sm text-cobre">{erro}</p>}
          {!itens && !erro && <p className="text-sm text-pedra">Carregando itens…</p>}
          {itens && !visiveis.length && <p className="text-sm text-pedra">Nenhum item encontrado.</p>}
          <ul className="grid grid-cols-2 gap-3">
            {visiveis.map((i) => (
              <li key={i.slug}>
                <button
                  type="button"
                  onClick={() => abrir(i.slug)}
                  disabled={!!abrindo}
                  className="group block w-full overflow-hidden rounded-2xl border border-nevoa text-left transition hover:border-grafite/30 hover:shadow-sm disabled:opacity-60"
                >
                  <span className="relative grid aspect-[4/3] place-items-center bg-linho">
                    {i.miniatura ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={i.miniatura} alt="" loading="lazy" className="h-full w-full object-contain p-2 mix-blend-multiply" />
                    ) : (
                      <span className="px-3 text-center text-[11px] text-pedra">{i.categoria}</span>
                    )}
                    {abrindo === i.slug && <span className="absolute h-5 w-5 animate-spin rounded-full border border-pedra/40 border-t-grafite" />}
                    {jaEstao.has(i.slug) && <span className="absolute left-2 top-2 rounded-full bg-white px-2 py-0.5 text-[10px] text-cobre">na cena</span>}
                  </span>
                  <span className="block px-3 py-2.5">
                    <span className="block text-xs font-medium leading-snug text-tinta">{i.nome}</span>
                    <span className="mt-0.5 block text-[10px] text-pedra">{marcas.length > 1 && <>{i.marca} · </>}{i.medidas} cm</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </>
  );
}
