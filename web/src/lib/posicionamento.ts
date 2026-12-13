// Onde um item entra na cena ao ser combinado. Medidas em metros; giro em graus em volta do eixo vertical (0 = frente para
// a câmera, +z). O arquiteto pode arrastar e girar depois; aqui é só um bom ponto de partida.
export type Posicao = { x: number; z: number; giro: number };
type Item = { categoria: string | null; x: number; z: number }; // largura e profundidade

const mesaDeSentar = (c: string | null) => /^(mesa de jantar|mesa bistr[oô]|escrivaninha)$/i.test(c ?? "");
const assento = (c: string | null) => /^cadeira$/i.test(c ?? "");

// Categorias que fazem mais sentido combinar com a do item aberto: aparecem primeiro na lista.
export function categoriasSugeridas(categoria: string | null): string[] {
  if (mesaDeSentar(categoria)) return ["Cadeira"];
  if (assento(categoria)) return ["Mesa de Jantar", "Mesa Bistrô", "Escrivaninha"];
  // sala completa: com o sofá entram poltronas, mesas de centro e laterais; com a poltrona, mesa lateral e pufe primeiro
  if (/^(sof[aá]|daybed)$/i.test(categoria ?? "")) return ["Poltrona", "Mesa de Centro", "Mesa Lateral", "Puff", "Pufe"];
  if (/^poltrona$/i.test(categoria ?? "")) return ["Mesa Lateral", "Puff", "Pufe", "Mesa de Centro", "Sofá"];
  if (/^mesa (lateral|de centro)$/i.test(categoria ?? "")) return ["Sofá", "Poltrona", "Mesa Lateral", "Mesa de Centro"];
  if (/^cama$/i.test(categoria ?? "")) return ["Mesa de Cabeceira"];
  if (/^bar$/i.test(categoria ?? "")) return ["Banqueta"];
  return [];
}

// Quanto a cadeira entra embaixo do tampo.
const encaixe = (cadeira: number, mesa: number) => Math.min(cadeira * 0.35, mesa * 0.3);

// Lugares em volta da mesa: frente e fundo (do centro para as pontas) e depois as cabeceiras, sempre virados para ela.
function lugares(mesa: Item, cadeira: Item): Posicao[] {
  const n = Math.max(1, Math.floor(mesa.x / (cadeira.x + 0.08)));
  const passo = mesa.x / n;
  const xs = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * passo).sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
  const z = mesa.z / 2 + cadeira.z / 2 - encaixe(cadeira.z, mesa.z);
  const x = mesa.x / 2 + cadeira.z / 2 - encaixe(cadeira.z, mesa.x);
  const lados = xs.flatMap((v) => [{ x: v, z, giro: 180 }, { x: v, z: -z, giro: 0 }]);
  const temCabeceira = mesa.z >= cadeira.x && !/escrivaninha/i.test(mesa.categoria ?? "");
  return temCabeceira ? [...lados, { x, z: 0, giro: 270 }, { x: -x, z: 0, giro: 90 }] : lados;
}

// Lugar relativo ao produto da página -> lugar na cena, quando ele foi girado ou arrastado.
function naCena(p: Posicao, base: Posicao): Posicao {
  const a = (base.giro * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: base.x + p.x * c + p.z * s, z: base.z - p.x * s + p.z * c, giro: (p.giro + base.giro) % 360 };
}

// direita: ponto mais à direita do que já está na cena. base: onde está o produto da página. giro: o da peça duplicada.
export function posicaoInicial(principal: Item, item: Item, ocupadas: Posicao[], direita: number, base: Posicao, giro = 0): Posicao {
  if (mesaDeSentar(principal.categoria) && assento(item.categoria)) {
    const livre = lugares(principal, item).map((l) => naCena(l, base)).find((l) => !ocupadas.some((o) => Math.hypot(o.x - l.x, o.z - l.z) < 0.35));
    if (livre) return livre;
  }
  if (assento(principal.categoria) && mesaDeSentar(item.categoria) && !ocupadas.length) {
    return naCena({ x: 0, z: principal.z / 2 + item.z / 2 - encaixe(principal.z, item.z), giro: 0 }, base);
  }
  const a = (giro * Math.PI) / 180;
  const largura = Math.abs(Math.cos(a)) * item.x + Math.abs(Math.sin(a)) * item.z; // a que a peça ocupa já girada
  return { x: direita + 0.2 + largura / 2, z: base.z, giro };
}
