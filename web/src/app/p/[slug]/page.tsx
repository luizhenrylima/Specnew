import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PaginaProduto from "@/components/PaginaProduto";
import { buscarProduto } from "@/lib/produtos";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const p = await buscarProduto((await params).slug);
  if (!p) return { title: "Produto não encontrado · Specifica" };
  return { title: `${p.nome} · ${p.marca ?? ""} · Specifica`, description: p.descricao ?? undefined };
}

// Link do produto sem loja: continua valendo nos catálogos onde já foi colado, mas mostra só o produto (sem combinar).
export default async function Produto({ params }: Params) {
  const p = await buscarProduto((await params).slug);
  if (!p) notFound();
  return <PaginaProduto produto={p} />;
}
