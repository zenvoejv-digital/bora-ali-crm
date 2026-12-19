/** Pontos de embarque: todos no mesmo formato "Cidade · Ponto · Rua, número · horário". Puro (CRM e site). */

/** Pontos de sempre (nome e rua oficiais). Um ponto digitado de outro jeito vira o daqui. */
export const PONTOS_PADRAO: { cidade: string; ponto: string; rua: string; chaves: string[] }[] = [
  { cidade: "Sorocaba", ponto: "Terminal SP", rua: "Rua Leopoldo Machado, 259", chaves: ["leopoldo machado", "terminal sao paulo", "terminal sp"] },
  { cidade: "Itu", ponto: "Cidade Nova", rua: "Rodovia Waldomiro Corrêa de Camargo, 53", chaves: ["waldomiro", "cidade nova"] },
  { cidade: "Itu", ponto: "Tenda", rua: "Avenida Nove de Julho, 897", chaves: ["nove de julho", "tenda"] },
  { cidade: "Salto", ponto: "Rodoviária", rua: "Rua Barão do Rio Branco, 1821", chaves: ["barao do rio branco", "rodoviari"] },
  { cidade: "Indaiatuba", ponto: "Rodoviária Nova", rua: "Rua dos Indaiás, 1791", chaves: ["indaias", "rodoviaria nova", "rodoviario novo", "rodoviaria"] },
  { cidade: "Campinas", ponto: "Largo do Pará", rua: "Avenida Aquidabã, 221", chaves: ["aquidaba", "largo do para"] },
];

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const MINUSCULAS = new Set(["de", "da", "do", "das", "dos", "e", "a", "o"]);
const HORA = /^(\d{1,2})\s*(?:[:h]\s*(\d{2})?)$/i;

/** "TERMINAL SÃO PAULO" → "Terminal São Paulo" (só mexe no que está todo em maiúsculas). */
function capitalizar(t: string): string {
  if (/[a-zà-ÿ]/.test(t)) return t;
  return t
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => (w.length <= 2 && /^[a-z]{2}$/.test(w) && !MINUSCULAS.has(w) ? w.toUpperCase() : i > 0 && MINUSCULAS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/** Separa por "·", "•", "|", ";" ou " . " / " - " com espaços (não quebra "Rua X - 120" sem espaço). */
export function partesDoEmbarque(linha: string): string[] {
  return String(linha ?? "")
    .split(/\s*[·•|;]\s*|\s+[.\-–]\s+|\s+[.]\s*(?=\d{1,2}[:h])/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** Uma linha de embarque no formato padrão. */
export function normalizarEmbarque(linha: string): string {
  const partes = partesDoEmbarque(linha);
  if (!partes.length) return "";
  let hora = "";
  const ult = partes[partes.length - 1];
  const h = HORA.exec(ult);
  if (h && partes.length > 1) {
    hora = `${h[1].padStart(2, "0")}:${h[2] ?? "00"}`;
    partes.pop();
  }
  // "SOROCABA TERMINAL SÃO PAULO" (sem separar a cidade): separa pela cidade conhecida
  const cidadeConhecida = PONTOS_PADRAO.map((p) => p.cidade).find((c) => semAcento(partes[0]).startsWith(`${semAcento(c)} `));
  if (cidadeConhecida) partes.splice(0, 1, cidadeConhecida, partes[0].slice(cidadeConhecida.length).trim());
  const cidade = capitalizar(partes[0]);
  const resto = partes.slice(1).map(capitalizar);
  const busca = semAcento(resto.join(" "));
  const padrao = PONTOS_PADRAO.find((p) => semAcento(p.cidade) === semAcento(cidade) && p.chaves.some((c) => busca.includes(c)));
  const saida = padrao ? [padrao.cidade, padrao.ponto, padrao.rua] : [cidade, ...resto];
  if (hora) saida.push(hora);
  return saida.join(" · ");
}

export const normalizarEmbarques = (linhas: string[]) => linhas.map(normalizarEmbarque).filter(Boolean);
