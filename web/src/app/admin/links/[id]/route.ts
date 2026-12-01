import { redirect } from "next/navigation";
import { adminAtual, enderecoSite } from "@/lib/admin";
import { buscarLoja } from "@/lib/lojas";
import { listarLojas, normalizar } from "@/lib/lojas-admin";
import { gerarPlanilha } from "@/lib/planilha";
import { listarProdutos } from "@/lib/produtos";

export const dynamic = "force-dynamic";

// Planilha com o link de cada produto da loja, para colar nos catálogos.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await adminAtual())) redirect("/admin");
  const { id } = await params;
  const cadastro = (await listarLojas()).find((l) => l.id === id);
  // o link da loja com todas as marcas é só da Specifica: não vai para arquivo
  const loja = cadastro && !cadastro.todasMarcas ? await buscarLoja(cadastro.codigo) : null;
  if (!loja) return new Response("Loja não encontrada ou desativada.", { status: 404 });

  const site = await enderecoSite();
  const ordem = new Intl.Collator("pt-BR");
  const linhas = (await listarProdutos(loja))
    .sort((a, b) => ordem.compare(a.marca, b.marca) || ordem.compare(a.categoria, b.categoria) || ordem.compare(a.nome, b.nome))
    .map((p) => [p.marca, p.categoria, p.nome, p.referencia, `${site}/${loja.codigo}/p/${p.slug}`]);
  const arquivo = gerarPlanilha(
    "Produtos",
    [{ titulo: "Marca", largura: 16 }, { titulo: "Categoria", largura: 22 }, { titulo: "Produto", largura: 44 }, { titulo: "Referência", largura: 14 }, { titulo: "Link", largura: 90 }],
    linhas,
    4,
  );
  return new Response(Buffer.from(arquivo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="links-${normalizar(loja.nome)}.xlsx"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
