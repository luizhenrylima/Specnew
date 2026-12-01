import type { DadosAcabamento, ParteProduto } from "@/components/AcabamentosProduto";
import type { Especificacoes } from "@/components/PainelOpcoes";
import type { ArquivoDownload } from "@/components/Downloads";

type Medidas<T> = { largura: T; profundidade: T; altura: T };

// Produto pronto para a tela: o mesmo formato serve para o item da página e para os itens combinados.
export type ProdutoTela = {
  slug: string;
  nome: string;
  referencia: string | null;
  categoria: string | null;
  descricao: string | null;
  marca: string | null;
  glb: string | null;
  medidasMm: Medidas<number | null>;
  medidasCm: Medidas<string>;
  medidasDisponiveis: string[];
  partes: ParteProduto[];
  dados: DadosAcabamento;
  notas: string[];
  especificacoes: Especificacoes;
  arquivos: ArquivoDownload[];
};

// Linha da lista "Combinar com".
export type ItemLista = {
  slug: string;
  nome: string;
  categoria: string;
  marca: string;
  medidas: string;          // "90 × 45 × 75" (cm)
  miniatura: string | null;
};
