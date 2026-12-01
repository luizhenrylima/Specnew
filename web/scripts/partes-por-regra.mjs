// Separa o 3D de cada produto em peças configuráveis por regras escritas à mão (<pasta>/partes-regras.json), direto na
// cena extraída do SKP, antes de montar o GLB. Serve para marcas em que o material ou o pedaço já diz a peça
// (ex.: madeira x couro). Depois rode blender-montar-glb.py para os mesmos produtos.
//
//   partes-regras.json: { "<slug>": {
//     "regras": [ { "papel": "estofado" | "estrutura" | ... | "-",     "-" = fica com o material original, sem troca; "fora" = sai do modelo
//                   "mat": "regex do material", "peca": "regex da peça",
//                   "area": [min, max]  (m² do pedaço conectado), "z": [min, max]  (cm do chão, pedaço inteiro dentro),
//                   "tri": { "zmin", "zmax", "ymin", "ymax" }  (por triângulo, em cm a partir do canto do modelo) } ],
//     "padrao": "estrutura",                papel do que não casa com nenhuma regra
//     "inicial": { "estofado": "<codigo>" } acabamento com que a peça aparece ao abrir (acabamentos-web/<codigo>-cor.jpg)
//     "materiais": { "<regex>": { "cor": [r,g,b], "alfa": 0.3 } }  corrige materiais que não são peça (metal, vidro) } }
//
// Lê conversao/<slug>/cena-base.json (cópia da cena original, criada na 1ª vez) e grava cena.json e partes.json.
// Uso (dentro de web/): node scripts/partes-por-regra.mjs ../amostras/lin-brasil [slug ...]
import fs from "node:fs";
import path from "node:path";

const [pasta, ...so] = process.argv.slice(2);
const regrasDe = JSON.parse(fs.readFileSync(path.join(pasta, "partes-regras.json"), "utf8"));
const fontesArq = path.join(pasta, "acabamentos-fonte.json");
const fontes = fs.existsSync(fontesArq) ? Object.fromEntries(JSON.parse(fs.readFileSync(fontesArq, "utf8")).map((x) => [x.codigo, x])) : {};

for (const [slug, d] of Object.entries(regrasDe)) {
  if (so.length && !so.includes(slug)) continue;
  const dir = path.join(pasta, "conversao", slug);
  const base = path.join(dir, "cena-base.json");
  if (!fs.existsSync(path.join(dir, "cena.json"))) { console.log(`ERRO ${slug}: sem cena.json`); continue; }
  if (!fs.existsSync(base)) fs.copyFileSync(path.join(dir, "cena.json"), base);
  const c = JSON.parse(fs.readFileSync(base, "utf8"));
  const V = c.vertices, T = c.triangulos;
  const lo = [1e9, 1e9, 1e9];
  for (const v of V) for (let k = 0; k < 3; k++) lo[k] = Math.min(lo[k], v[k]);
  const cm = (v, k) => (v - lo[k]) * 100;
  const nomeMat = (i) => (i >= 0 ? c.materiais[i].nome : "SEM");

  // pedaços conectados (mesmo material e mesma peça)
  const pai = T.map((_, i) => i);
  const raiz = (i) => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; };
  const dono = new Map();
  T.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const chave = `${t[k]}:${t[6]}:${t[7]}`;
      if (!dono.has(chave)) { dono.set(chave, i); continue; }
      const a = raiz(i), b = raiz(dono.get(chave));
      if (a !== b) pai[a] = b;
    }
  });
  const ilhas = new Map();
  T.forEach((t, i) => {
    const r = raiz(i);
    let x = ilhas.get(r);
    if (!x) ilhas.set(r, (x = { area: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], mat: nomeMat(t[6]), peca: c.pecas[t[7]] ?? "" }));
    const [A, B, C] = [V[t[0]], V[t[1]], V[t[2]]];
    const u = B.map((z, k) => z - A[k]), w = C.map((z, k) => z - A[k]);
    x.area += 0.5 * Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]);
    for (const p of [A, B, C]) for (let k = 0; k < 3; k++) { x.lo[k] = Math.min(x.lo[k], p[k]); x.hi[k] = Math.max(x.hi[k], p[k]); }
  });
  const regras = (d.regras ?? []).map((r) => ({ ...r, mat: r.mat && new RegExp(r.mat, "i"), peca: r.peca && new RegExp(r.peca, "i") }));
  const casa = (r, x, t) => {
    if (r.mat && !r.mat.test(x.mat)) return false;
    if (r.peca && !r.peca.test(x.peca)) return false;
    if (r.area && (x.area < (r.area[0] ?? 0) || x.area > (r.area[1] ?? 1e9))) return false;
    if (r.z && (cm(x.lo[2], 2) < (r.z[0] ?? -1) || cm(x.hi[2], 2) > (r.z[1] ?? 1e9))) return false;
    if (r.tri) {
      const g = [0, 1, 2].map((k) => cm((V[t[0]][k] + V[t[1]][k] + V[t[2]][k]) / 3, k));
      if (g[2] < (r.tri.zmin ?? -1e9) || g[2] > (r.tri.zmax ?? 1e9) || g[1] < (r.tri.ymin ?? -1e9) || g[1] > (r.tri.ymax ?? 1e9)) return false;
    }
    return true;
  };

  // materiais novos: um por (papel, material original), ou um só por papel quando há acabamento inicial
  const mats = c.materiais.map((m) => {
    const aj = Object.entries(d.materiais ?? {}).find(([re]) => new RegExp(re, "i").test(m.nome))?.[1];
    return aj ? { ...m, ...aj, ...(aj.cor ? { textura: null } : {}) } : m;
  });
  const idx = new Map(), partes = {}, areas = {};
  const material = (papel, orig) => {
    const ini = d.inicial?.[papel];
    const chave = ini ? `${papel}|${ini}` : `${papel}|${orig}`;
    if (idx.has(chave)) return idx.get(chave);
    let m;
    if (ini) {
      const arq = path.join(pasta, "acabamentos-web", `${ini}-cor.jpg`);
      fs.copyFileSync(arq, path.join(dir, `ini_${ini}.jpg`));
      m = { nome: `${papel}|${ini}`, cor: [255, 255, 255], alfa: 1, textura: `ini_${ini}.jpg`, escala: [1, 1] };
    } else {
      const o = orig >= 0 ? mats[orig] : { nome: "sem-material", cor: [200, 200, 200], alfa: 1, textura: null, escala: [1, 1] };
      let nome = `${papel}|${o.nome}`.slice(0, 50);
      for (let k = 2; mats.some((x) => x.nome === nome); k++) nome = `${`${papel}|${o.nome}`.slice(0, 46)}~${k}`;
      m = { ...o, nome };
    }
    mats.push(m);
    idx.set(chave, mats.length - 1);
    (partes[papel] ??= []).push(m.nome);
    return mats.length - 1;
  };
  const novos = T.map((t, i) => {
    const x = ilhas.get(raiz(i));
    const papel = regras.find((r) => casa(r, x, t))?.papel ?? d.padrao ?? "-";
    const [A, B, C] = [V[t[0]], V[t[1]], V[t[2]]];
    const u = B.map((z, k) => z - A[k]), w = C.map((z, k) => z - A[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    areas[papel] = (areas[papel] ?? 0) + Math.hypot(...n) / 2;
    if (papel === "fora") return null;
    if (papel === "-") return t;
    const mi = material(papel, t[6]);
    const ini = d.inicial?.[papel];
    if (!ini) return [...t.slice(0, 6), mi, t[7]];
    // coordenadas de textura no tamanho real; o veio (v) acompanha o comprimento do pedaço
    const f = fontes[ini] ?? { cm: 50 }, larg = f.cm / 100, alt = larg * (f.proporcao ?? 1);
    const dim = x.hi.map((h, k) => h - x.lo[k]);
    const comp = dim.indexOf(Math.max(...dim));
    const ax = n.map(Math.abs), eixo = ax.indexOf(Math.max(...ax));
    const [p, q] = [0, 1, 2].filter((k) => k !== eixo);
    const [ku, kv] = p === comp ? [q, p] : q === comp ? [p, q] : [p, q];
    const uv = (P) => [P[ku] / larg, P[kv] / alt];
    return [t[0], t[1], t[2], uv(A), uv(B), uv(C), mi, t[7]];
  });
  // sem os pedaços "fora", sobram vértices sem uso: renumera para não contarem na medida do modelo
  const ficam = novos.filter(Boolean), nv = new Map(), vertices = [];
  for (const t of ficam) for (let k = 0; k < 3; k++) {
    if (!nv.has(t[k])) { nv.set(t[k], vertices.length); vertices.push(V[t[k]]); }
    t[k] = nv.get(t[k]);
  }
  fs.writeFileSync(path.join(dir, "cena.json"), JSON.stringify({ ...c, vertices, materiais: mats, triangulos: ficam }));
  fs.writeFileSync(path.join(dir, "partes.json"), JSON.stringify(partes, null, 1));
  console.log(`OK ${slug} ${Object.entries(areas).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(" · ")}`);
}
