/**
 * Reserva feita no site → linhas da tabela reservas (uma por passageiro), no MESMO formato que a
 * planilha grava (colunas da aba Reservas em `dados`). Puro: testável sem banco.
 */
import { z } from "zod";
import { formatoData } from "@/lib/intl";

export const PRAZO_SINAL_HORAS = 24;
export const DESCONTO_ANIVERSARIO = "10%";
export const STATUS_RESERVA = ["Aguardando sinal", "Sinal pago", "Pago", "Prazo vencido", "Cancelada"] as const;
export type StatusReserva = (typeof STATUS_RESERVA)[number];
export const PAGAR_SINAL = "Sinal (50%)";
export const PAGAR_TOTAL = "Valor total (quitar já)";

const txt = (max: number) => z.preprocess((v) => (v == null ? "" : String(v)), z.string().max(max)).transform((v) => v.trim());
const num = z.preprocess((v) => (v === "" || v == null ? 0 : Number(v)), z.number().finite().min(0).max(1_000_000));
const int = z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(0).max(130).nullable());

const responsavel = z
  .object({ nome: txt(150), papel: txt(60), cpf: txt(20), rg: txt(30), telefone: txt(30), nascimento: txt(20), email: txt(150) })
  .partial();
const menor = z.object({ vinculo: txt(40).optional(), responsavel: responsavel.nullable().optional() }).nullable().optional();

export const reservaSiteSchema = z.object({
  tipo: z.literal("reserva"),
  codigo: z.string().regex(/^BA-[A-Z0-9]{4,8}$/),
  atendente: txt(30).optional(),
  /** "loja": cadastro feito pela equipe na loja física; senão, pelo próprio cliente no site */
  origem: z.enum(["site", "loja"]).optional(),
  viagem: z.object({ id: z.string().min(1).max(80), destino: txt(150), data: txt(40), dia: txt(40).optional(), valor: num.optional() }),
  contratante: z.object({
    nome: txt(150).pipe(z.string().min(2)),
    rg: txt(30).optional(),
    cpf: txt(20).optional(),
    nascimento: txt(20).optional(),
    idade: int.optional(),
    telefone: txt(30).optional(),
    email: txt(150).optional(),
    endereco: txt(400).optional(),
    // CEP obrigatório na reserva (o site já pede; aqui garante)
    cep: txt(12).refine((v) => v.replace(/\D/g, "").length === 8, "CEP"),
    cidade: txt(100).optional(),
    embarque: txt(150).optional(),
    emergenciaNome: txt(150).optional(),
    emergenciaTelefone: txt(30).optional(),
    valor: num.optional(),
    autorizacao: txt(500).optional(),
    menor,
  }),
  acompanhantes: z
    .array(
      z.object({
        nome: txt(150).pipe(z.string().min(1)),
        rg: txt(30).optional(),
        cpf: txt(20).optional(),
        nascimento: txt(20).optional(),
        idade: int.optional(),
        valor: num.optional(),
        autorizacao: txt(500).optional(),
        menor,
        embarque: txt(150).optional(),
      }),
    )
    .max(20)
    .default([]),
  pagamento: z
    .object({ forma: txt(60).optional(), parcelas: z.coerce.number().int().min(1).max(24).optional(), total: num.optional(), sinal: num.optional(), quitar: z.boolean().optional(), agora: num.optional() })
    .default({}),
  saude: txt(1000).optional(),
  observacoes: txt(1000).optional(),
  aceitaNovidades: z.boolean().optional(),
  prazoSinal: txt(40).optional(),
});
export type ReservaSite = z.infer<typeof reservaSiteSchema>;

/** Mesmos rótulos da planilha (VINC_ROTULO do Apps Script). */
export const VINC_ROTULO: Record<string, string> = {
  pai: "Pai ou mãe",
  resp: "Responsável legal",
  parente: "Parente",
  outro: "Outra pessoa",
  junto: "Viaja com o responsável",
  acomp: "Viaja com adulto da reserva",
  sozinho: "Viaja só com o grupo",
};

const moeda = (v: number) => (v || v === 0 ? `R$ ${v.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}` : "");

function fmtSP(d: Date, comHora = true) {
  const p = formatoData("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...(comHora ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const } : {}),
  }).format(d);
  return p.replace(",", "");
}

/** Prazo do sinal: o que o site pediu, desde que no futuro e no máximo 24 h (igual à planilha). */
export function prazoDoSinal(pedido: string | undefined, agora: Date): Date {
  const limite = agora.getTime() + PRAZO_SINAL_HORAS * 3600_000;
  const p = Date.parse(pedido ?? "");
  return new Date(p > agora.getTime() && p <= limite + 600_000 ? Math.min(p, limite) : limite);
}

/** "Sim (12/01): 10% de desconto já aplicado no site" quando faz aniversário no mês da viagem. */
export function textoAniversario(nascimento: string | undefined, dataViagem: string): string {
  const n = /^(\d{1,2})\/(\d{1,2})\//.exec(String(nascimento ?? ""));
  const d = /(\d{1,2})(?:\D+\d{1,2})?\/(\d{1,2})/.exec(String(dataViagem ?? ""));
  if (!n || !d || Number(n[2]) !== Number(d[2])) return "";
  return `Sim (${n[1].padStart(2, "0")}/${n[2].padStart(2, "0")}): ${DESCONTO_ANIVERSARIO} de desconto já aplicado no site`;
}

function colunasMenor(m: ReservaSite["contratante"]["menor"]): Record<string, string> {
  const r = m?.responsavel ?? {};
  return {
    "Contratante é (menor)": m ? VINC_ROTULO[m.vinculo ?? ""] ?? "" : "",
    "Responsável (nome)": m ? r.nome ?? "" : "",
    "Responsável é": m ? r.papel ?? "" : "",
    "Responsável (CPF)": m ? r.cpf ?? "" : "",
    "Responsável (RG)": m ? r.rg ?? "" : "",
    "Responsável (telefone)": m ? r.telefone ?? "" : "",
    "Link da autorização": "",
    "Autorização entregue": m ? "FALSE" : "",
    "Responsável (nascimento)": m ? r.nascimento ?? "" : "",
    "Responsável (e-mail)": m ? r.email ?? "" : "",
  };
}

/**
 * Viagem a 10 dias ou menos: a reserva é do valor total e, no site, somente no Pix à vista.
 * Quem estava com a página antiga aberta e escolheu cartão entra como Pix, com aviso para o gestor.
 * Na loja a forma de pagamento continua livre. Vale também para a cópia que vai para a planilha.
 */
export function aplicarRegra10Dias(r: ReservaSite): ReservaSite {
  const p = r.pagamento ?? {};
  const pagamento = { ...p, quitar: true, agora: p.total ?? p.agora };
  if (r.origem === "loja") return { ...r, pagamento };
  const trocou = !!p.forma && !/^pix$/i.test(p.forma);
  const aviso = `[Escolheu ${p.forma}, mas faltam 10 dias ou menos: somente Pix à vista]`;
  return { ...r, pagamento: { ...pagamento, forma: "Pix", parcelas: 1 }, ...(trocou ? { observacoes: `${r.observacoes ?? ""} ${aviso}`.trim() } : {}) };
}

export type LinhaReservaNova = {
  codigo: string;
  ordem: number;
  recebido_em: string;
  status: StatusReserva;
  viagem_id: string;
  destino: string;
  data_viagem: string;
  tipo: string;
  nome: string;
  cpf: string | null;
  nascimento: string | null;
  telefone: string | null;
  email: string | null;
  embarque: string | null;
  pagamento: string | null;
  total_reserva: number | null;
  valor_passageiro: number | null;
  aceita_novidades: boolean;
  dados: Record<string, string | number | boolean>;
};

export function montarLinhas(r: ReservaSite, agora: Date, extras: Record<string, string | number | boolean> = {}): { linhas: LinhaReservaNova[]; prazo: Date } {
  const prazo = prazoDoSinal(r.prazoSinal, agora);
  const v = r.viagem;
  const c = r.contratante;
  const p = r.pagamento ?? {};
  const novidades = r.aceitaNovidades ? "Sim" : "Não";
  const recebido = fmtSP(agora);
  const status: StatusReserva = "Aguardando sinal";
  const base = { "Recebido em": recebido, Código: r.codigo, Status: status, "ID viagem": v.id, Destino: v.destino, Data: v.data, "Feita em": r.origem === "loja" ? "Loja física" : "Site" };
  const nula = (s?: string) => (s && s.trim() ? s.trim() : null);

  const linhas: LinhaReservaNova[] = [];
  linhas.push({
    codigo: r.codigo,
    ordem: 1,
    recebido_em: agora.toISOString(),
    status,
    viagem_id: v.id,
    destino: v.destino,
    data_viagem: v.data,
    tipo: "Contratante",
    nome: c.nome,
    cpf: nula(c.cpf),
    nascimento: nula(c.nascimento),
    telefone: nula(c.telefone),
    email: nula(c.email),
    embarque: nula(c.embarque),
    pagamento: nula(p.forma),
    total_reserva: p.total ?? null,
    valor_passageiro: c.valor ?? null,
    aceita_novidades: !!r.aceitaNovidades,
    dados: {
      ...base,
      Tipo: "Contratante",
      Nome: c.nome,
      RG: c.rg ?? "",
      CPF: c.cpf ?? "",
      Nascimento: c.nascimento ?? "",
      Idade: c.idade == null ? "" : String(c.idade),
      Telefone: c.telefone ?? "",
      "E-mail": c.email ?? "",
      Endereço: c.endereco ?? "",
      Embarque: c.embarque ?? "",
      "Emergência (nome)": c.emergenciaNome ?? "",
      "Emergência (tel.)": c.emergenciaTelefone ?? "",
      "Necessidades / saúde": r.saude ?? "",
      Pagamento: p.forma ?? "",
      Parcelas: p.parcelas ? String(p.parcelas) : "",
      "Total da reserva": moeda(p.total ?? 0),
      "Sinal (50%)": moeda(p.sinal ?? 0),
      Observações: r.observacoes ?? "",
      "WhatsApp que recebeu": r.atendente ?? "",
      "Aceita novidades": novidades,
      "Valor do passageiro": moeda(c.valor ?? 0),
      "Autorização do menor": c.autorizacao ?? "",
      ...colunasMenor(c.menor),
      "Prazo do sinal": fmtSP(prazo),
      "Link de pagamento": "",
      "Sinal pago em": "",
      "Confirmação ao cliente": "",
      "Aniversariante do mês": textoAniversario(c.nascimento, v.data),
      "Pagar agora": p.quitar ? PAGAR_TOTAL : PAGAR_SINAL,
      ...extras,
    },
  });
  r.acompanhantes.forEach((a, i) => {
    linhas.push({
      codigo: r.codigo,
      ordem: i + 2,
      recebido_em: agora.toISOString(),
      status,
      viagem_id: v.id,
      destino: v.destino,
      data_viagem: v.data,
      tipo: `Acompanhante de ${c.nome}`,
      nome: a.nome,
      cpf: nula(a.cpf),
      nascimento: nula(a.nascimento),
      telefone: nula(c.telefone),
      email: null,
      embarque: nula(a.embarque) ?? nula(c.embarque),
      pagamento: null,
      total_reserva: null,
      valor_passageiro: a.valor ?? null,
      aceita_novidades: !!r.aceitaNovidades,
      dados: {
        ...base,
        Tipo: `Acompanhante de ${c.nome}`,
        Nome: a.nome,
        RG: a.rg ?? "",
        CPF: a.cpf ?? "",
        Nascimento: a.nascimento ?? "",
        Idade: a.idade == null ? "" : String(a.idade),
        Telefone: c.telefone ?? "",
        Embarque: a.embarque || c.embarque || "",
        "Emergência (nome)": c.emergenciaNome ?? "",
        "Emergência (tel.)": c.emergenciaTelefone ?? "",
        "WhatsApp que recebeu": r.atendente ?? "",
        "Aceita novidades": novidades,
        "Valor do passageiro": moeda(a.valor ?? 0),
        "Autorização do menor": a.autorizacao ?? "",
        ...colunasMenor(a.menor),
        "Aniversariante do mês": textoAniversario(a.nascimento, v.data),
      },
    });
  });
  return { linhas, prazo };
}

/**
 * Status de uma reserva aplicado aos passageiros (igual à planilha):
 * pagamento confirmado não "ressuscita" acompanhante cancelado à parte.
 */
export function novoStatusDaLinha(atual: string | null, tipo: string | null, novo: StatusReserva): string {
  const pago = novo === "Sinal pago" || novo === "Pago";
  if (pago && atual === "Cancelada" && !/^Contratante/.test(tipo ?? "")) return atual;
  return novo;
}
