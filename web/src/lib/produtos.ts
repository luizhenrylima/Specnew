import "server-only";

import { cache } from "react";
import { criarClientePublico } from "@/lib/supabase/server";
import { urlPublica } from "@/lib/supabase/env";
import type { AcabamentoLib, FamiliaMarca, ParteProduto } from "@/components/AcabamentosProduto";
import type { Especificacoes } from "@/components/PainelOpcoes";
import type { ArquivoDownload } from "@/components/Downloads";
import type { ItemLista, ModuloTela, ProdutoTela } from "@/lib/tipos";
import type { Loja } from "@/lib/lojas";

// Regra da marca (família -> coleções) e os acabamentos das coleções usadas pelas partes deste produto.
async function buscarAcabamentos(marcaId: string, partes: ParteProduto[]) {
  const familiasUsadas = [...new Set(partes.flatMap((p) => p.familias))];
  if (!familiasUsadas.length) return { familias: [], acabamentos: [] };
  const supabase = criarClientePublico();
  const { data: familias } = await supabase
    .from("marca_familias").select("familia, rotulo, colecoes, brilho, ordem").eq("marca_id", marcaId).in("familia", familiasUsadas);
  const colecoes = [...new Set((familias ?? []).flatMap((f) => f.colecoes as string[]))];
  const { data: acabamentos } = colecoes.length
    ? await supabase.from("acabamentos")
        .select("id, nome, colecao, cor_hex, textura_cor_path, textura_normal_path, textura_miniatura_path, tamanho_real_cm, tamanho_real_altura_cm, rugosidade, metalico")
        .eq("ativo", true).in("colecao", colecoes).order("ordem")
    : { data: [] };
  // "Couríssimos (Essenza)" -> "Couríssimos": a cartela pode ser de uma marca que a loja não vende.
  // Nomes que ficariam iguais ganham número, para as amostras de duas coleções não se misturarem.
  const nomes = new Map<string, string>(), usados = new Set<string>();
  for (const c of colecoes) {
    const base = c.replace(/\s*\([^()]*\)$/, "");
    let nome = base;
    for (let n = 2; usados.has(nome); n++) nome = `${base} ${n}`;
    usados.add(nome);
    nomes.set(c, nome);
  }
  const limpo = (c: string) => nomes.get(c) ?? c;
  return {
    familias: ((familias ?? []) as FamiliaMarca[]).map((f) => ({ ...f, colecoes: f.colecoes.map(limpo) })),
    acabamentos: ((acabamentos ?? []) as AcabamentoLib[]).map((a) => ({ ...a, colecao: limpo(a.colecao) })),
  };
}

// Ordem e textos dos downloads. Formatos ainda não gerados aparecem como "Em breve".
// Só estes quatro aparecem para o arquiteto (DXF 3D, DAE, 3DS e GLB saíram da página).
const FORMATOS = [
  { formato: "dwg", titulo: "DWG", uso: "AutoCAD · planta e vistas 2D em centímetros", extensao: ".dwg", grupo: "cad" },
  { formato: "skp", titulo: "SKP", uso: "SketchUp 2017 ou mais recente · em centímetros", extensao: ".skp", grupo: "3d" },
  { formato: "obj", titulo: "OBJ com texturas", uso: "Lumion, SketchUp, 3ds Max, Revit · em metros", extensao: "-obj.zip", grupo: "3d" },
  { formato: "fbx", titulo: "FBX", uso: "Lumion, 3ds Max, Twinmotion, D5", extensao: ".fbx", grupo: "3d" },
] as const;

const tamanho = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

const cm = (mm: number | null) => (mm == null ? "—" : (mm / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 }));

const CAMPOS =
  "id, nome, slug, linha, variante, referencia, categoria, descricao, largura_mm, profundidade_mm, altura_mm, glb_path, thumb_path, especificacoes, notas_acabamento, marca_id, modulo_de, modulo_braco, marcas(nome, slug), produto_medidas(rotulo, ordem, largura_mm, profundidade_mm, altura_mm), arquivos_download(formato, path, tamanho_bytes), produto_partes(rotulo, familias, materiais, ordem)";
const consultarProdutos = () => criarClientePublico().from("produtos").select(CAMPOS);
type LinhaProduto = NonNullable<Awaited<ReturnType<typeof consultarProdutos>>["data"]>[number];

// Tudo que a página de um produto mostra. Com loja, só devolve produto das marcas dela.
// Módulo de sofá não tem página própria: aparece dentro da página do sofá.
export const buscarProduto = cache(async (slug: string, loja?: Loja): Promise<ProdutoTela | null> => {
  if (loja && !loja.marcas.length) return null;
  let consulta = consultarProdutos().eq("slug", slug).is("modulo_de", null);
  if (loja) consulta = consulta.in("marca_id", loja.marcas.map((m) => m.id));
  const { data: p } = await consulta.maybeSingle();
  if (!p) return null;
  // cartela e módulos não dependem um do outro: as duas consultas vão juntas ao banco
  const [dados, { data: filhos }] = await Promise.all([
    buscarAcabamentos(p.marca_id, (p.produto_partes as ParteProduto[]) ?? []),
    consultarProdutos().eq("modulo_de", p.id).order("modulo_ordem"),
  ]);
  const tela = montarTela(p, dados);
  if (filhos?.length) {
    // os módulos usam os acabamentos escolhidos no sofá: não precisam da cartela própria
    const semCartela = { familias: [], acabamentos: [] };
    tela.modulos = filhos.map((f): ModuloTela => {
      const m = montarTela(f, semCartela);
      const prefixo = `${p.nome} – `;
      return { ...m, tipo: m.nome.startsWith(prefixo) ? m.nome.slice(prefixo.length) : m.nome,
        braco: (f.modulo_braco as ModuloTela["braco"]) ?? null, miniatura: urlPublica(f.thumb_path) };
    });
  }
  return tela;
});

function montarTela(p: LinhaProduto, dados: Awaited<ReturnType<typeof buscarAcabamentos>>): ProdutoTela {
  const slug = p.slug;
  const marca = p.marcas as unknown as { nome: string; slug: string } | null;
  type LinhaMedida = { rotulo: string; ordem: number; largura_mm: number | null; profundidade_mm: number | null; altura_mm: number | null };
  const medidas = [...((p.produto_medidas as LinhaMedida[]) ?? [])].sort((a, b) => a.ordem - b.ordem);
  const gerados = (p.arquivos_download as { formato: string; path: string; tamanho_bytes: number | null }[]) ?? [];
  const partes = (p.produto_partes as ParteProduto[]) ?? [];
  // versão do modelo: muda quando as peças mudam, para o navegador não usar um GLB antigo em cache
  // (os nomes de material do GLB precisam bater com os da peça para a troca de acabamento funcionar)
  const assinatura = partes.flatMap((x) => x.materiais).sort().join("|");
  let h = 0;
  for (let i = 0; i < assinatura.length; i++) h = (h * 31 + assinatura.charCodeAt(i)) | 0;
  const glb = p.glb_path ? `${urlPublica(p.glb_path)}?v=${(h >>> 0).toString(36)}` : urlPublica(p.glb_path);

  const arquivos: ArquivoDownload[] = FORMATOS.map((f) => {
    const arq = gerados.find((d) => d.formato === f.formato);
    const url = arq ? urlPublica(arq.path) : null;
    return {
      formato: f.formato, titulo: f.titulo, uso: f.uso, grupo: f.grupo,
      // arquivos grandes podem ter sido guardados compactados (ex.: SKP de 68 MB vira .skp.zip)
      url: url ? `${url}?download=${encodeURIComponent(slug + (arq!.path.endsWith(".zip") && !f.extensao.endsWith(".zip") ? `-${f.formato}.zip` : f.extensao))}` : null,
      tamanho: arq?.tamanho_bytes ? tamanho(arq.tamanho_bytes) : null,
    };
  });

  return {
    slug: p.slug, nome: p.nome, referencia: p.referencia, categoria: p.categoria, descricao: p.descricao,
    marca: marca?.nome ?? null, glb,
    medidasMm: { largura: p.largura_mm, profundidade: p.profundidade_mm, altura: p.altura_mm },
    medidasCm: { largura: cm(p.largura_mm), profundidade: cm(p.profundidade_mm), altura: cm(p.altura_mm) },
    medidasDisponiveis: medidas.map((m) => ({ rotulo: m.rotulo, largura: m.largura_mm, profundidade: m.profundidade_mm, altura: m.altura_mm })),
    partes, dados, notas: (p.notas_acabamento as string[]) ?? [],
    especificacoes: (p.especificacoes ?? {}) as Especificacoes,
    arquivos,
  };
}

// Todos os produtos publicados das marcas da loja, para o arquivo de links.
export async function listarProdutos(loja: Loja) {
  if (!loja.marcas.length) return [];
  const marcaDe = new Map(loja.marcas.map((m) => [m.id, m.nome]));
  const lista: { slug: string; nome: string; marca: string; categoria: string; referencia: string }[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await criarClientePublico()
      .from("produtos")
      .select("slug, nome, categoria, referencia, marca_id")
      .in("marca_id", [...marcaDe.keys()])
      .is("modulo_de", null)
      .order("slug")
      .range(de, de + 999);
    if (error) throw new Error(error.message);
    for (const p of data ?? []) {
      lista.push({ slug: p.slug, nome: p.nome, marca: marcaDe.get(p.marca_id) ?? "", categoria: p.categoria ?? "", referencia: p.referencia ?? "" });
    }
    if ((data ?? []).length < 1000) return lista;
  }
}

// Produtos que a loja pode combinar (todas as marcas dela que têm modelo 3D). O banco devolve no máximo 1000 por vez.
export async function listarItens(loja: Loja): Promise<ItemLista[]> {
  if (!loja.marcas.length) return [];
  const marcaDe = new Map(loja.marcas.map((m) => [m.id, m.nome]));
  const itens: ItemLista[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await criarClientePublico()
      .from("produtos")
      .select("slug, nome, categoria, marca_id, largura_mm, profundidade_mm, altura_mm, thumb_path")
      .in("marca_id", [...marcaDe.keys()])
      .is("modulo_de", null)
      .not("glb_path", "is", null)
      .order("nome").order("slug")
      .range(de, de + 999);
    if (error) throw new Error(error.message);
    for (const p of data ?? []) {
      itens.push({
        slug: p.slug, nome: p.nome, categoria: p.categoria ?? "Outros", marca: marcaDe.get(p.marca_id) ?? "",
        medidas: [p.largura_mm, p.profundidade_mm, p.altura_mm].map((v) => (v ? Math.round(v / 10) : "—")).join(" × "),
        miniatura: urlPublica(p.thumb_path),
      });
    }
    if ((data ?? []).length < 1000) return itens;
  }
}
