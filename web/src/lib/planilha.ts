import "server-only";

import { strToU8, zipSync } from "fflate";

// Planilha .xlsx simples: cabeçalho fixo em negrito, filtro e uma coluna de links clicáveis.
// Todo valor vai como texto: o Excel não interpreta nada como fórmula.
type Coluna = { titulo: string; largura: number };

const xml = (s: string) =>
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const letra = (i: number) => String.fromCharCode(65 + i); // até 26 colunas
const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const PAC = "http://schemas.openxmlformats.org/package/2006";
const TIPO = "application/vnd.openxmlformats-officedocument.spreadsheetml";

export function gerarPlanilha(aba: string, colunas: Coluna[], linhas: string[][], colunaLink: number): Uint8Array {
  const celula = (c: number, l: number, v: string, estilo: number) =>
    v ? `<c r="${letra(c)}${l}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>` : "";
  const dados = [
    `<row r="1">${colunas.map((c, i) => celula(i, 1, c.titulo, 1)).join("")}</row>`,
    ...linhas.map((vs, i) => `<row r="${i + 2}">${vs.map((v, c) => celula(c, i + 2, v, c === colunaLink ? 2 : 0)).join("")}</row>`),
  ].join("");
  const ultima = `${letra(colunas.length - 1)}${linhas.length + 1}`;
  const links = linhas.map((_, i) => `<hyperlink ref="${letra(colunaLink)}${i + 2}" r:id="rId${i + 1}"/>`).join("");

  const arquivos: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="${PAC}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TIPO}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TIPO}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${TIPO}.styles+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${PAC}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="${xml(aba)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${PAC}/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `<styleSheet xmlns="${MAIN}"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${MAIN}" xmlns:r="${REL}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${colunas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.largura}" customWidth="1"/>`).join("")}</cols><sheetData>${dados}</sheetData><autoFilter ref="A1:${ultima}"/>${links ? `<hyperlinks>${links}</hyperlinks>` : ""}</worksheet>`,
    "xl/worksheets/_rels/sheet1.xml.rels": `<Relationships xmlns="${PAC}/relationships">${linhas.map((vs, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/hyperlink" Target="${xml(vs[colunaLink])}" TargetMode="External"/>`).join("")}</Relationships>`,
  };
  return zipSync(Object.fromEntries(Object.entries(arquivos).map(([nome, texto]) => [nome, strToU8(CAB + texto)])));
}
