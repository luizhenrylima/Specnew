import "server-only";

import { cache } from "react";
import { criarClienteAdmin, criarClientePublico } from "@/lib/supabase/server";

export type MarcaLoja = { id: string; nome: string; slug: string; logo_path: string | null };
export type Loja = { nome: string; codigo: string; todasMarcas: boolean; marcas: MarcaLoja[] };

// nome da loja + 8 caracteres sorteados (mesma regra do banco); qualquer outro endereço nem chega a consultar
const CODIGO = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{8}$/;

// Loja pelo código do endereço, já com as marcas que ela vende. Tudo que a loja mostra parte desta lista:
// produto de marca fora dela não existe no link da loja, mesmo trocando o endereço à mão.
export const buscarLoja = cache(async (codigo: string): Promise<Loja | null> => {
  if (!CODIGO.test(codigo)) return null;
  const { data, error } = await criarClienteAdmin()
    .from("lojas")
    .select("nome, codigo, todas_marcas, loja_marcas(marca_id)")
    .eq("codigo", codigo)
    .eq("ativa", true)
    .maybeSingle();
  if (error) throw new Error(`Erro ao ler a loja: ${error.message}`);
  if (!data) return null;

  const ids = ((data.loja_marcas ?? []) as { marca_id: string }[]).map((x) => x.marca_id);
  if (!data.todas_marcas && !ids.length) return { nome: data.nome, codigo: data.codigo, todasMarcas: false, marcas: [] };
  let consulta = criarClientePublico().from("marcas").select("id, nome, slug, logo_path").eq("ativa", true).order("nome");
  if (!data.todas_marcas) consulta = consulta.in("id", ids);
  const { data: marcas, error: erroMarcas } = await consulta;
  if (erroMarcas) throw new Error(`Erro ao ler as marcas da loja: ${erroMarcas.message}`);
  return { nome: data.nome, codigo: data.codigo, todasMarcas: data.todas_marcas, marcas: (marcas ?? []) as MarcaLoja[] };
});
