import type { Metadata } from "next";
import { EntrarAdmin } from "@/components/EntrarAdmin";
import { PainelLojas } from "@/components/PainelLojas";
import { adminAtual, enderecoSite } from "@/lib/admin";
import { listarLojas, listarMarcas } from "@/lib/lojas-admin";

export const dynamic = "force-dynamic";

// same-origin: não passa o endereço adiante e mantém a conferência de origem das ações do servidor
export const metadata: Metadata = { title: "Lojas · Specifica", robots: { index: false, follow: false }, referrer: "same-origin" };

export default async function PaginaAdmin() {
  const admin = await adminAtual();
  if (!admin) return <EntrarAdmin />;
  const [lojas, marcas, site] = await Promise.all([listarLojas(), listarMarcas(), enderecoSite()]);
  return <PainelLojas lojas={lojas} marcas={marcas} site={site} email={admin.email} />;
}
