import { buscarLoja } from "@/lib/lojas";
import { listarItens } from "@/lib/produtos";

export const dynamic = "force-dynamic";

// Lista "Combinar com": só produtos das marcas da loja.
export async function GET(_req: Request, { params }: { params: Promise<{ loja: string }> }) {
  const loja = await buscarLoja((await params).loja);
  if (!loja) return Response.json({ erro: "Loja não encontrada" }, { status: 404 });
  return Response.json(await listarItens(loja), { headers: { "Cache-Control": "private, no-store" } });
}
