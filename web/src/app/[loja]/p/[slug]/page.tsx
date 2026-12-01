import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PaginaProduto from "@/components/PaginaProduto";
import { buscarLoja } from "@/lib/lojas";
import { buscarProduto } from "@/lib/produtos";

type Params = { params: Promise<{ loja: string; slug: string }> };

async function buscar({ params }: Params) {
  const { loja: codigo, slug } = await params;
  const loja = await buscarLoja(codigo);
  return { loja, produto: loja && (await buscarProduto(slug, loja)) };
}

export async function generateMetadata(p: Params): Promise<Metadata> {
  const { loja, produto } = await buscar(p);
  if (!loja || !produto) return { title: "Produto não encontrado" };
  return { title: `${produto.nome} · ${produto.marca ?? ""} · ${loja.nome}`, description: produto.descricao ?? undefined };
}

// Produto no link da loja: só abre se a marca for da loja, e só combina com itens das marcas dela.
export default async function ProdutoDaLoja(p: Params) {
  const { loja, produto } = await buscar(p);
  if (!loja || !produto) notFound();
  return <PaginaProduto produto={produto} loja={loja.codigo} />;
}
