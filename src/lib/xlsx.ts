/** Gera um .xlsx simples e editável no próprio navegador, sem biblioteca (poupa o servidor). Puro. */

export type AbaPlanilha = {
  nome: string;
  titulo: string;
  subtitulo: string;
  colunas: { titulo: string; largura: number; centro?: boolean; /** fica amarela enquanto estiver vazia */ obrigatoria?: boolean }[];
  linhas: (string | number)[][];
};

const xml = (t: string) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const letra = (i: number) => String.fromCharCode(65 + i);
const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** Texto fica como texto: CPF e RG não perdem o zero da frente nem viram conta. */
function celula(ref: string, v: string | number, estilo: number): string {
  if (typeof v === "number") return `<c r="${ref}" s="${estilo}"><v>${v}</v></c>`;
  return v ? `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>` : `<c r="${ref}" s="${estilo}"/>`;
}

const LINHA_TITULOS = 4;
function folha(a: AbaPlanilha): string {
  const ultima = letra(a.colunas.length - 1);
  const primeira = LINHA_TITULOS + 1;
  const fim = LINHA_TITULOS + Math.max(1, a.linhas.length);
  const linhas = [
    `<row r="1" ht="24" customHeight="1">${celula("A1", a.titulo, 1)}</row>`,
    `<row r="2" ht="18" customHeight="1">${celula("A2", a.subtitulo, 2)}</row>`,
    `<row r="${LINHA_TITULOS}" ht="20" customHeight="1">${a.colunas.map((c, i) => celula(letra(i) + LINHA_TITULOS, c.titulo, 3)).join("")}</row>`,
    ...a.linhas.map((l, n) => `<row r="${primeira + n}" ht="18" customHeight="1">${a.colunas.map((c, i) => celula(letra(i) + (primeira + n), l[i] ?? "", c.centro ? 5 : 4)).join("")}</row>`),
  ];
  const vazias = a.colunas.map((c, i) => (c.obrigatoria ? letra(i) : "")).filter(Boolean)
    .map((c, i) => `<conditionalFormatting sqref="${c}${primeira}:${c}${fim}"><cfRule type="expression" dxfId="0" priority="${i + 1}"><formula>LEN(TRIM(${c}${primeira}))=0</formula></cfRule></conditionalFormatting>`).join("");
  return `${CAB}<worksheet xmlns="${NS}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${ultima}${fim}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="${LINHA_TITULOS}" topLeftCell="A${primeira}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>${a.colunas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.largura}" customWidth="1"/>`).join("")}</cols><sheetData>${linhas.join("")}</sheetData><mergeCells count="2"><mergeCell ref="A1:${ultima}1"/><mergeCell ref="A2:${ultima}2"/></mergeCells>${vazias}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}

const borda = (l: string) => `<${l} style="thin"><color rgb="FFBFC7D1"/></${l}>`;
const xf = (fonte: number, fundo: number, b: number, alinhar: string, texto = true) =>
  `<xf numFmtId="${texto ? 49 : 0}" fontId="${fonte}" fillId="${fundo}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${alinhar}/></xf>`;
const ESTILOS = `${CAB}<styleSheet xmlns="${NS}"><fonts count="4"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="15"/><name val="Calibri"/><family val="2"/></font><font><sz val="11"/><color rgb="FF475569"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0B4F8A"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${["left", "right", "top", "bottom"].map(borda).join("")}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6">${xf(0, 0, 0, "", false)}${xf(1, 0, 0, "")}${xf(2, 0, 0, "")}${xf(3, 2, 1, ' horizontal="center"')}${xf(0, 0, 1, "")}${xf(0, 0, 1, ' horizontal="center"', false)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="1"><dxf><fill><patternFill patternType="solid"><fgColor rgb="FFFFF2B3"/><bgColor rgb="FFFFF2B3"/></patternFill></fill></dxf></dxfs></styleSheet>`;

function crc32(b: Uint8Array): number {
  let c = ~0;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

/** Zip sem compressão: basta para uma lista de passageiros. */
function zip(arquivos: [string, string][]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const num = (v: number, n: number) => Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 255);
  const partes: Uint8Array[] = [];
  const indice: Uint8Array[] = [];
  let pos = 0;
  for (const [nome, texto] of arquivos) {
    const n = enc.encode(nome);
    const d = enc.encode(texto);
    // versão, opções, método 0, hora, data (01/01/2020), crc, tamanhos, nome
    const comum = [...num(20, 2), ...num(0, 2), ...num(0, 2), ...num(0, 2), ...num(0x5021, 2), ...num(crc32(d), 4), ...num(d.length, 4), ...num(d.length, 4), ...num(n.length, 2), ...num(0, 2)];
    partes.push(new Uint8Array([0x50, 0x4b, 3, 4, ...comum]), n, d);
    indice.push(new Uint8Array([0x50, 0x4b, 1, 2, ...num(20, 2), ...comum, ...num(0, 2), ...num(0, 2), ...num(0, 2), ...num(0, 4), ...num(pos, 4)]), n);
    pos += 30 + n.length + d.length;
  }
  const tamIndice = indice.reduce((s, x) => s + x.length, 0);
  const fim = new Uint8Array([0x50, 0x4b, 5, 6, ...num(0, 4), ...num(arquivos.length, 2), ...num(arquivos.length, 2), ...num(tamIndice, 4), ...num(pos, 4), ...num(0, 2)]);
  const out = new Uint8Array(pos + tamIndice + fim.length);
  let i = 0;
  for (const p of [...partes, ...indice, fim]) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}

export function gerarXlsx(abas: AbaPlanilha[]): Uint8Array<ArrayBuffer> {
  const tipo = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  return zip([
    ["[Content_Types].xml", `${CAB}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${tipo}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${tipo}.styles+xml"/>${abas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${tipo}.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${CAB}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${CAB}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${abas.map((a, i) => `<sheet name="${xml(a.nome.replace(/[[\]:*?/\\]/g, " ").slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${abas.map((a, i) => `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${xml(a.nome.replace(/[[\]:*?/\\]/g, " ").slice(0, 31).replace(/'/g, "''"))}'!$${LINHA_TITULOS}:$${LINHA_TITULOS}</definedName>`).join("")}</definedNames></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${CAB}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${abas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${abas.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", ESTILOS],
    ...abas.map((a, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, folha(a)]),
  ]);
}
