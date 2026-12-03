import type { DadosAcabamento, ParteProduto } from "@/components/AcabamentosProduto";
import type { Especificacoes } from "@/components/PainelOpcoes";
import type { ArquivoDownload } from "@/components/Downloads";

type Medidas<T> = { largura: T; profundidade: T; altura: T };

// Uma das medidas da tabela da fábrica ("160 x 45 x 55"); em mm quando a tabela traz o número.
export type OpcaoMedida = { rotulo: string } & Medidas<number | null>;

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
  medidasDisponiveis: OpcaoMedida[];
  partes: ParteProduto[];
  dados: DadosAcabamento;
  notas: string[];
  especificacoes: Especificacoes;
  arquivos: ArquivoDownload[];
  // sofá modular: as peças que o arquiteto usa para montar a composição (só no produto da página)
  modulos?: ModuloTela[];
};

// Peça de um sofá modular. tipo = nome na tabela ("Módulo um braço"); braco = lado do braço no modelo, visto de frente.
export type ModuloTela = ProdutoTela & { tipo: string; braco: "esquerda" | "direita" | null; miniatura: string | null };

// Linha da lista "Combinar com".
export type ItemLista = {
  slug: string;
  nome: string;
  categoria: string;
  marca: string;
  medidas: string;          // "90 × 45 × 75" (cm)
  miniatura: string | null;
};
