/** Regras de aniversário (puras: rodam no servidor e no navegador). Fuso: São Paulo. */
import { formatoData } from "@/lib/intl";

export const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
] as const;

/** Hoje em São Paulo: ano, mês (1-12) e dia. */
export function hojeSP(agora = new Date()) {
  const [a, m, d] = formatoData("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(agora).split("-").map(Number);
  return { ano: a, mes: m, dia: d };
}

export type Aniversario = {
  dia: number;
  mes: number;
  /** "15/03" */
  rotulo: string;
  /** idade que completa no aniversário deste ano */
  idade: number | null;
  /** dias até o próximo aniversário (0 = hoje) */
  diasAte: number;
  hoje: boolean;
  /** já passou neste mês/ano */
  passou: boolean;
};

function diaDoAno(ano: number, mes: number, dia: number) {
  return Date.UTC(ano, mes - 1, dia) / 86_400_000;
}

/** Lê 'AAAA-MM-DD' e calcula o aniversário em relação a hoje. Nasceu em 29/02 → comemora em 28/02 nos anos não bissextos. */
export function aniversario(nascimento: string | null | undefined, agora = new Date()): Aniversario | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(nascimento ?? "");
  if (!m) return null;
  const [anoN, mes, diaN] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mes < 1 || mes > 12 || diaN < 1 || diaN > 31) return null;
  const h = hojeSP(agora);
  const bissexto = (a: number) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
  const diaNoAno = (a: number) => (mes === 2 && diaN === 29 && !bissexto(a) ? 28 : diaN);

  const hojeN = diaDoAno(h.ano, h.mes, h.dia);
  let alvoAno = h.ano;
  let alvo = diaDoAno(alvoAno, mes, diaNoAno(alvoAno));
  const passou = alvo < hojeN;
  if (passou) {
    alvoAno += 1;
    alvo = diaDoAno(alvoAno, mes, diaNoAno(alvoAno));
  }
  const idade = anoN > 1900 && anoN <= h.ano ? h.ano - anoN : null;
  return {
    dia: diaN,
    mes,
    rotulo: `${String(diaN).padStart(2, "0")}/${String(mes).padStart(2, "0")}`,
    idade: idade && idade > 0 && idade < 130 ? idade : null,
    diasAte: alvo - hojeN,
    hoje: alvo === hojeN,
    passou,
  };
}

/** Texto curto para a lista: "hoje!", "amanhã", "em 5 dias", "já foi (dia 3)". */
export function quandoAniversario(a: Aniversario, mesFiltro?: number): string {
  if (a.hoje) return "hoje!";
  if (mesFiltro && a.passou && a.mes === mesFiltro) return "já passou";
  if (a.diasAte === 1) return "amanhã";
  if (a.diasAte <= 31) return `em ${a.diasAte} dias`;
  return "";
}

export function primeiroNomeBonito(nome: string | null | undefined): string {
  const p = (nome ?? "").trim().split(/\s+/)[0] ?? "";
  return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : "";
}

export const PERCENTUAL_PRESENTE = 10;

export function mensagemAniversario(nome: string, opts: { presente: boolean; empresa?: string }) {
  const n = primeiroNomeBonito(nome);
  const empresa = opts.empresa ?? "Bora Ali Excursões";
  const linhas = [
    `Feliz aniversário${n ? `, ${n}` : ""}! 🎉`,
    "",
    `A equipe da ${empresa} deseja um novo ano cheio de alegria, saúde e viagens inesquecíveis.`,
  ];
  if (opts.presente) {
    linhas.push(
      "",
      `🎁 E tem presente: viajando com a gente no mês do seu aniversário, você ganha ${PERCENTUAL_PRESENTE}% de desconto no passeio.`,
      "Bora comemorar viajando?",
    );
  }
  return linhas.join("\n");
}
