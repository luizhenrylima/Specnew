import type { Metadata } from "next";
import { headers } from "next/headers";
import { EntrarAdmin } from "@/components/EntrarAdmin";
import { PainelLojas } from "@/components/PainelLojas";
import { adminAtual } from "@/lib/admin";
import { listarLojas, listarMarcas } from "@/lib/lojas-admin";

export const dynamic = "force-dynamic";

// same-origin: não passa o endereço adiante e mantém a conferência de origem das ações do servidor
export const metadata: Metadata = { title: "Lojas · Specifica", robots: { index: false, follow: false }, referrer: "same-origin" };

export default async function PaginaAdmin() {
  const admin = await adminAtual();
  if (!admin) return <EntrarAdmin />;
  const [lojas, marcas, h] = await Promise.all([listarLojas(), listarMarcas(), headers()]);
  const host = h.get("host") ?? "specnew.vercel.app";
  const site = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
  return <PainelLojas lojas={lojas} marcas={marcas} site={site} email={admin.email} />;
}
