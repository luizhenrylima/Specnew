import { preload } from "react-dom";
import type { ProdutoTela } from "@/lib/tipos";
import Visualizador3D from "./Visualizador3D";
import { Composicao, FichaProduto, PainelComposicao } from "./Composicao";
import { Configurador } from "./Configurador";
import Downloads from "./Downloads";
import TelaCarregamento from "./TelaCarregamento";

// Layout de configurador: produto em destaque à esquerda, opções em seções que abrem à direita, downloads no rodapé.
// loja = código do link da loja: libera combinar com outros itens das marcas dela. Sem loja (link antigo do catálogo), só o produto.
export default function PaginaProduto({ produto: p, loja }: { produto: ProdutoTela; loja?: string }) {
  // o navegador já começa a baixar o 3D enquanto carrega os scripts da página (antes só começava depois deles);
  // "anonymous" = mesmo pedido que o visualizador faz, para ele reaproveitar este download
  if (p.glb) preload(p.glb, { as: "fetch", crossOrigin: "anonymous" });
  const tela = (
    <div className="min-h-screen bg-white pb-[72px]">
      <div className="lg:grid lg:h-[calc(100vh-72px)] lg:grid-cols-[minmax(0,1fr)_460px]">
        {/* Palco do 3D: preso no topo no celular, ocupa a altura toda no computador. */}
        <section className="sticky top-0 z-10 h-[46vh] min-h-[280px] bg-linho lg:static lg:h-full">
          {p.glb ? (
            <Visualizador3D url={p.glb} medidasMm={p.medidasMm} />
          ) : (
            <div className="grid h-full place-items-center text-sm text-pedra">Modelo 3D em breve</div>
          )}
        </section>

        <section className="px-5 pb-10 pt-8 lg:overflow-y-auto lg:border-l lg:border-nevoa lg:px-10 lg:pt-12">
          <PainelComposicao>
            <FichaProduto produto={p} />
          </PainelComposicao>
        </section>
      </div>

      <Downloads nome={p.nome} referencia={p.referencia} arquivos={p.arquivos} />
    </div>
  );

  return (
    <Configurador partes={p.partes.map((x) => ({ rotulo: x.rotulo, materiais: x.materiais ?? [] }))}>
      {/* A página é embutida no site da loja: sem cabeçalho, sem logo fixo e sem links para outras páginas.
          A marca Specifica aparece só na tela de carregamento. */}
      <TelaCarregamento esperar3d={!!p.glb} />
      {loja || p.modulos?.length ? (
        <Composicao loja={loja} principal={{ slug: p.slug, nome: p.nome, categoria: p.categoria }} modulos={p.modulos}>{tela}</Composicao>
      ) : (
        tela
      )}
    </Configurador>
  );
}
