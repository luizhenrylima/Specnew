import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { buscarLoja } from "@/lib/lojas";

export const dynamic = "force-dynamic";

// O código da loja faz parte do endereço: fora dos buscadores e sem passar adiante para outros sites.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function LayoutLoja({ children, params }: { children: React.ReactNode; params: Promise<{ loja: string }> }) {
  if (!(await buscarLoja((await params).loja))) notFound();
  return children;
}
