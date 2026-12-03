import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { buscarLoja } from "@/lib/lojas";
import { criarClientePublico } from "@/lib/supabase/server";

type Params = { params: Promise<{ loja: string; marca: string }> };

async function buscar({ params }: Params) {
  const { loja: codigo, marca: slug } = await params;
  const loja = await buscarLoja(codigo);
  // marca fora da lista da loja responde igual a uma marca que não existe
  return { loja, marca: loja?.marcas.find((m) => m.slug === slug) };
}

export async function generateMetadata(p: Params): Promise<Metadata> {
  const { loja, marca } = await buscar(p);
  return { title: marca && loja ? `${marca.nome} · ${loja.nome}` : "Specifica" };
}

// Produtos de uma marca da loja, com o link da loja para cada um: é este endereço que ela cola no site e nos catálogos.
export default async function PaginaMarcaLoja(p: Params) {
  const { loja, marca } = await buscar(p);
  if (!loja || !marca) notFound();

  const { data: produtos } = await criarClientePublico()
    .from("produtos")
    .select("nome, slug, referencia, categoria, largura_mm, profundidade_mm, altura_mm")
    .eq("marca_id", marca.id)
    .is("modulo_de", null)
    .order("categoria")
    .order("nome");

  const porCategoria = new Map<string, NonNullable<typeof produtos>>();
  for (const x of produtos ?? []) {
    const c = x.categoria ?? "Outros";
    porCategoria.set(c, [...(porCategoria.get(c) ?? []), x]);
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <Link href={`/${loja.codigo}`} className="text-sm text-neutral-500 hover:underline">
        ← {loja.nome}
      </Link>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight">{marca.nome}</h1>
      <p className="mt-1 text-sm text-neutral-500">{produtos?.length ?? 0} produtos com visualizador 3D</p>

      {[...porCategoria].map(([cat, itens]) => (
        <section key={cat} className="mt-8">
          <h2 className="border-b border-neutral-200 pb-2 text-sm font-semibold uppercase tracking-wider text-neutral-500">
            {cat} <span className="font-normal">({itens.length})</span>
          </h2>
          <ul className="mt-2 divide-y divide-neutral-100">
            {itens.map((x) => (
              <li key={x.slug} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <Link href={`/${loja.codigo}/p/${x.slug}`} className="font-medium hover:underline">{x.nome}</Link>
                <span className="text-xs text-neutral-500">
                  {x.referencia && <>Ref. {x.referencia} · </>}
                  {[x.largura_mm, x.profundidade_mm, x.altura_mm].map((v) => (v ? Math.round(v / 10) : "—")).join(" × ")} cm
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
