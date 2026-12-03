import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buscarLoja } from "@/lib/lojas";
import { criarClientePublico } from "@/lib/supabase/server";
import { urlPublica } from "@/lib/supabase/env";

type Params = { params: Promise<{ loja: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const loja = await buscarLoja((await params).loja);
  return { title: loja ? `${loja.nome} · Specifica` : "Specifica" };
}

// Entrada do link da loja: só as marcas com que ela trabalha, com a quantidade de produtos de cada uma.
export default async function PaginaLoja({ params }: Params) {
  const loja = await buscarLoja((await params).loja);
  if (!loja) notFound();
  const supabase = criarClientePublico();
  const marcas = await Promise.all(
    loja.marcas.map(async (m) => {
      const { count } = await supabase.from("produtos").select("id", { count: "exact", head: true }).eq("marca_id", m.id).is("modulo_de", null);
      return { ...m, total: count ?? 0 };
    }),
  );

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">{loja.nome}</h1>
      <p className="mt-1 text-sm text-neutral-500">Escolha uma marca para ver os produtos com visualizador 3D.</p>

      {marcas.length > 0 ? (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {marcas.map((m) => {
            const logo = urlPublica(m.logo_path);
            return (
              <li key={m.slug}>
                <Link
                  href={`/${loja.codigo}/m/${m.slug}`}
                  className="flex items-center gap-4 rounded-xl border border-neutral-200 p-4 transition hover:border-neutral-400 hover:shadow-sm"
                >
                  {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logo} alt="" className="h-12 w-12 rounded-full object-contain" />
                  ) : (
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-neutral-900 text-lg font-semibold text-white">
                      {m.nome.charAt(0)}
                    </span>
                  )}
                  <span>
                    <span className="block font-medium">{m.nome}</span>
                    <span className="block text-xs text-neutral-500">{m.total} produtos</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-8 text-neutral-500">Nenhuma marca liberada para esta loja ainda.</p>
      )}
    </main>
  );
}
