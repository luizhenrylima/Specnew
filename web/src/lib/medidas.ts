import type { OpcaoMedida } from "./tipos";

type Mm = { largura: number | null; profundidade: number | null; altura: number | null };

export const EIXOS = ["largura", "profundidade", "altura"] as const;

export const cmDe = (mm: number) => (mm / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 });

// Dá para mostrar no 3D: a tabela traz número e a medida não foge demais da do modelo (linhas como "24 x 35 x 50"
// num aparador de 250 cm são erro de digitação ou outra peça).
export function esticavel(o: OpcaoMedida, base: Mm) {
  let algum = false;
  for (const e of EIXOS) {
    const a = o[e], b = base[e];
    if (a == null) continue;
    algum = true;
    if (b != null && b > 0 && (a / b < 0.35 || a / b > 3)) return false;
  }
  return algum;
}

// Qual opção é a medida do próprio modelo 3D (a mais próxima, com folga de 1 cm ou 3%); -1 se nenhuma.
export function indiceBase(opcoes: OpcaoMedida[], base: Mm) {
  let melhor = -1, menor = Infinity;
  opcoes.forEach((o, i) => {
    let soma = 0, algum = false;
    for (const e of EIXOS) {
      const a = o[e], b = base[e];
      if (a == null || b == null) continue;
      const d = Math.abs(a - b);
      if (d > Math.max(10, 0.03 * b)) return;
      soma += d;
      algum = true;
    }
    if (algum && soma < menor) { menor = soma; melhor = i; }
  });
  return melhor;
}
