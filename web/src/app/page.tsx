import { Logo } from "@/components/Logo";

// Página inicial sem lista de marcas: cada loja entra pelo seu próprio link.
export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-6 px-4 text-center">
      <h1 className="text-grafite"><Logo className="h-14" /></h1>
      <p className="text-sm font-light text-pedra">Visualizador 3D e downloads técnicos para arquitetos.</p>
    </main>
  );
}
