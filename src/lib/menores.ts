/**
 * Menores de idade nas reservas: lê o que a planilha já calculou (coluna "Autorização do menor",
 * link do PDF, "Autorização entregue") e monta os dados de quem assina, com a mesma regra do site
 * (assets/js/autorizacao.js · precisaResp / quemAssina / exigeFirma).
 */

export type Responsavel = {
  nome: string;
  papel: string; // "Mãe", "Pai", "Tutor(a) ou guardião(ã)", "Pai ou mãe"…
  cpf: string;
  rg: string;
  nascimento: string;
  telefone: string;
  email: string;
  /** true quando quem assina é o próprio contratante da reserva */
  ehContratante: boolean;
};

export type Menor = {
  nome: string;
  idadeNaViagem: number | null;
  ehContratante: boolean;
  /** pronta = todos os dados para a autorização; pendente = falta algo */
  situacao: "pronta" | "pendente";
  /** o que falta (quando pendente), como a planilha escreveu */
  falta: string;
  /** frase da planilha: "assinada por Fulana (mãe), entregue no embarque" */
  resumo: string;
  firmaReconhecida: boolean;
  entregue: boolean;
  pdfUrl: string;
  /** acompanhante: o que o contratante é para o menor · contratante menor: com quem viaja */
  vinculo: string;
  responsavel: Responsavel | null;
};

type Linha = { nome: string | null; telefone?: string | null; tipo: string | null; dados: Record<string, unknown> };

const t = (d: Record<string, unknown> | undefined, k: string) => {
  const v = d?.[k];
  return v === null || v === undefined ? "" : String(v).trim();
};

function linkDrive(url: string) {
  return /^https:\/\/(drive|docs)\.google\.com\//.test(url) ? url : "";
}

/** "Pai ou mãe" / "Responsável legal" → assina o contratante; "Parente" / "Outra pessoa" → responsável à parte. */
const VINCULO_CONTRATANTE_ASSINA = ["Pai ou mãe", "Responsável legal"];

export function lerMenor(p: Linha, contratante: Linha | null): Menor | null {
  const d = p.dados ?? {};
  const aut = t(d, "Autorização do menor");
  const m = /^Menor \((\d+) anos? na viagem\):\s*([\s\S]*)$/.exec(aut);
  if (!m) return null;
  const idade = Number(m[1]);
  const resto = m[2];
  const pendente = /PENDENTE/i.test(resto);
  const ehContratante = (p.tipo ?? "").startsWith("Contratante");
  const vinculo = t(d, "Contratante é (menor)");

  let responsavel: Responsavel | null = null;
  const temResp = !!t(d, "Responsável (nome)");
  const contratanteAssina = !ehContratante && VINCULO_CONTRATANTE_ASSINA.includes(vinculo);
  if (contratanteAssina && contratante) {
    const c = contratante.dados ?? {};
    responsavel = {
      nome: contratante.nome ?? t(c, "Nome"),
      papel: vinculo === "Responsável legal" ? "Tutor(a) ou guardião(ã)" : "Pai ou mãe",
      cpf: t(c, "CPF"),
      rg: t(c, "RG"),
      nascimento: t(c, "Nascimento"),
      telefone: contratante.telefone ?? t(c, "Telefone"),
      email: t(c, "E-mail"),
      ehContratante: true,
    };
  } else if (temResp) {
    responsavel = {
      nome: t(d, "Responsável (nome)"),
      papel: t(d, "Responsável é"),
      cpf: t(d, "Responsável (CPF)"),
      rg: t(d, "Responsável (RG)"),
      nascimento: t(d, "Responsável (nascimento)"),
      telefone: t(d, "Responsável (telefone)"),
      email: t(d, "Responsável (e-mail)"),
      ehContratante: false,
    };
  }

  return {
    nome: p.nome ?? t(d, "Nome"),
    idadeNaViagem: Number.isFinite(idade) ? idade : null,
    ehContratante,
    situacao: pendente ? "pendente" : "pronta",
    falta: pendente ? resto.replace(/^autoriza[çc][ãa]o PENDENTE,?\s*(falta\s*)?/i, "").trim() : "",
    resumo: pendente ? "" : resto.replace(/^autoriza[çc][ãa]o\s*/i, "").trim(),
    firmaReconhecida: /firma reconhecida/i.test(resto),
    entregue: t(d, "Autorização entregue").toUpperCase() === "TRUE",
    pdfUrl: pendente ? "" : linkDrive(t(d, "Link da autorização")),
    vinculo,
    responsavel,
  };
}

/** Menores de uma reserva (linhas já em ordem: contratante primeiro). */
export function menoresDaReserva(linhas: Linha[]): Menor[] {
  const contratante = linhas.find((l) => (l.tipo ?? "").startsWith("Contratante")) ?? null;
  return linhas.map((l) => lerMenor(l, contratante)).filter((x): x is Menor => !!x);
}

/** Texto curto da situação da autorização. */
export function situacaoAutorizacao(m: Menor): { texto: string; tom: "ok" | "alerta" | "pendente" } {
  if (m.situacao === "pendente") return { texto: "Autorização pendente", tom: "pendente" };
  if (m.entregue) return { texto: "Autorização entregue ✓", tom: "ok" };
  return { texto: m.firmaReconhecida ? "Entregar no embarque · firma reconhecida" : "Entregar no embarque", tom: "alerta" };
}
