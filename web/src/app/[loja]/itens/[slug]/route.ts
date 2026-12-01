import { buscarLoja } from "@/lib/lojas";
import { buscarProduto } from "@/lib/produtos";

export const dynamic = "force-dynamic";

// Um item para combinar (modelo, peças e acabamentos). Produto de marca fora da loja responde 404, como se não existisse.
export async function GET(_req: Request, { params }: { params: Promise<{ loja: string; slug: string }> }) {
  const { loja: codigo, slug } = await params;
  const loja = await buscarLoja(codigo);
  const produto = loja && (await buscarProduto(slug, loja));
  if (!produto) return Response.json({ erro: "Item não encontrado" }, { status: 404 });
  return Response.json(produto, { headers: { "Cache-Control": "private, no-store" } });
}
