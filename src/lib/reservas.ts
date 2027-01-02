import "server-only";

import { createClient } from "@/lib/supabase/server";
import { menoresDaReserva, type Menor } from "@/lib/menores";
import { brl, inicioViagem, numeroBr, quitarAte as quitarAteDe } from "@/lib/contrato";
import { conferirSoma, ehParte, leituraAtual, pagouNoCartao, situacaoSemComprovante, TITULO_PARTE } from "@/lib/comprovante";
import { oQueFazerAtual } from "@/lib/o-que-fazer";
import { CAMPOS_COLO, regraColo, usaVaga, type ViagemColo } from "@/lib/viagens";
import { cobradoEm } from "@/lib/trava-envio";
import { ehDeColo } from "@/lib/preco-passageiro";
import { isoDe } from "@/lib/autorizacao";
import { descontosDaReserva, type DescontoAniversario } from "@/lib/desconto-aniversario";
import { formatoData } from "@/lib/intl";
import { lerPagamentos, restanteAPagar, resumoPagamentos, type ResumoPagamentos } from "@/lib/pagamentos";

/** Uma linha por passageiro, como vem da planilha do site (copiada a cada 10 min). */
export type LinhaReserva = {
  codigo: string;
  ordem: number;
  recebido_em: string | null;
  status: string | null;
  viagem_id: string | null;
  destino: string | null;
  data_viagem: string | null;
  tipo: string | null;
  nome: string | null;
  telefone: string | null;
  embarque: string | null;
  pagamento: string | null;
  total_reserva: number | null;
  valor_passageiro: number | null;
  cliente_id: number | null;
  dados: Record<string, string>;
};

export type ComprovanteDaLista = { caminho: string; rotulo: string; voltarPara: "" | "Aguardando sinal" | "Sinal pago" };

export type Reserva = {
  codigo: string;
  recebidoEm: string | null;
  status: string;
  viagemId: string;
  destino: string;
  dataViagem: string;
  contratante: LinhaReserva;
  passageiros: LinhaReserva[];
  total: number;
  /** campos da aba Reservas da planilha */
  oQueFazer: string;
  contrato: string;
  comprovante: string;
  pixConferido: boolean;
  quitarAte: string;
  pagarAgora: string;
  /** parcelas do cartão de crédito (1 = à vista) */
  parcelas: number;
  /** "Pago", "Sinal pago", "Parcelado 6x"… (como o cliente pagou, para a lista) */
  rotuloPagamento: string;
  /** o que entrou e as parcelas a receber, quando o gestor registrou os pagamentos */
  pagamentos: ResumoPagamentos | null;
  /** quanto falta pagar (sinal pago) e o prazo para quitar */
  restante: number;
  quitarAteData: string | null;
  /** dias corridos até o prazo de quitar (negativo = vencido); null quando não se aplica */
  diasParaQuitar: number | null;
  /** link do último comprovante (Drive) e o resultado da leitura automática */
  comprovanteUrl: string;
  comprovanteLeitura: string;
  /** "ok" valor confere · "alerta" não bate ou não deu para ler · "" sem leitura */
  leituraTom: "ok" | "alerta" | "";
  contratoUrl: string;
  /** comprovante cujo valor não bateu com o sinal, o restante nem o total: "gestor" decide */
  decidir: "" | "lendo" | "gestor";
  decidirTexto: string;
  /** quando o gestor mandou o contrato pelo WhatsApp (o botão fica desativado por 24 horas) */
  contratoEnviadoEm: string;
  /** última cobrança que ainda vale (os botões de cobrar ficam desativados por 24 horas) */
  cobradoEm: string;
  /** última cobrança mandada pelo botão; "aResolver": ainda na mesma situação de quando foi cobrada */
  cobranca: { em: string; tipo: "restante" | "total" | "sinal" | "vencida"; status: string; por: string } | null;
  aResolver: boolean;
  /** cadastro feito na loja física (pela equipe) ou pelo cliente no site */
  naLoja: boolean;
  /** comprovantes guardados no CRM (enviados no site ou anexados pela equipe) */
  comprovantesCrm: number;
  /** abre o último comprovante guardado no CRM (só a equipe) */
  comprovanteCrmUrl: string;
  /** cada comprovante do CRM, na ordem em que chegou (para abrir e excluir) */
  comprovantesLista: ComprovanteDaLista[];
  /** passageiros menores de idade, com a autorização e quem assina */
  menores: Menor[];
  /** aniversariantes do mês da viagem e o desconto de 10% de cada um */
  aniversariantes: DescontoAniversario[];
  /** quem ocupa lugar no ônibus (sem cancelados e sem criança de colo): é o número que aparece nas contagens */
  lugares: number;
  /** crianças de colo, que ficam fora da contagem */
  deColo: number;
};

export type Viagem = {
  id: string;
  destino: string;
  data: string;
  reservas: Reserva[];
  passageiros: number;
  /** crianças de colo: não contam em passageiros nem nas vagas */
  deColo: number;
  confirmados: number;
  aguardando: number;
  receita: number;
  /** situação do pagamento, em pessoas (passageiros) e reservas */
  pagos: number;
  faltaSinal: { pessoas: number; reservas: number };
  faltaQuitar: { pessoas: number; reservas: number; valor: number };
  vencidos: { pessoas: number; reservas: number };
  /** quanto ainda falta entrar: viagem inteira de quem não deu sinal + restante de quem deu */
  aReceber: number;
};

export const STATUS_RESERVA = ["Aguardando sinal", "Sinal pago", "Pago", "Prazo vencido", "Cancelada"] as const;
export const SEM_VAGA = ["Cancelada", "Prazo vencido"];

/** Cores de cada situação nos filtros e na borda das linhas (uma cor por aba). */
export const COR_ABA: Record<string, { ativa: string; inativa: string; borda: string; ponto: string }> = {
  "": { ativa: "bg-primaria text-white", inativa: "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50", borda: "border-l-slate-200", ponto: "bg-primaria" },
  "Aguardando sinal": { ativa: "bg-amber-500 text-white", inativa: "bg-amber-50 text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100", borda: "border-l-amber-400", ponto: "bg-amber-400" },
  "Sinal pago": { ativa: "bg-sky-600 text-white", inativa: "bg-sky-50 text-sky-800 ring-1 ring-sky-200 hover:bg-sky-100", borda: "border-l-sky-500", ponto: "bg-sky-500" },
  Pago: { ativa: "bg-emerald-600 text-white", inativa: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100", borda: "border-l-emerald-500", ponto: "bg-emerald-500" },
  "Prazo vencido": { ativa: "bg-red-600 text-white", inativa: "bg-red-50 text-red-800 ring-1 ring-red-200 hover:bg-red-100", borda: "border-l-red-500", ponto: "bg-red-500" },
  Cancelada: { ativa: "bg-slate-600 text-white", inativa: "bg-slate-100 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-200", borda: "border-l-slate-400", ponto: "bg-slate-400" },
};

export function corStatus(status: string): string {
  switch (status) {
    case "Pago":
      return "bg-emerald-100 text-emerald-800";
    case "Sinal pago":
      return "bg-sky-100 text-sky-800";
    case "Aguardando sinal":
      return "bg-amber-100 text-amber-800";
    case "Prazo vencido":
      return "bg-red-100 text-red-800";
    case "Cancelada":
      return "bg-slate-200 text-slate-600";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

const SELECT =
  "codigo, ordem, recebido_em, status, viagem_id, destino, data_viagem, tipo, nome, telefone, embarque, pagamento, total_reserva, valor_passageiro, cliente_id, dados";

/** Como foi pago: "Parcelado 6x" no cartão de crédito em parcelas; senão o próprio status de pagamento. */
export function rotuloPagamento(status: string, pagamento: string, parcelas: number): string {
  const pago = status === "Pago" || status === "Sinal pago";
  if (!pago) return "";
  if (/cr[eé]dito/i.test(pagamento) && parcelas > 1) return `${status === "Pago" ? "Parcelado" : "Sinal parcelado"} ${parcelas}x no cartão`;
  if (/cr[eé]dito|d[eé]bito/i.test(pagamento)) return `${status} no cartão`;
  return `${status}${/pix/i.test(pagamento) || !pagamento ? " no Pix" : ""}`;
}

const diaSP = (dt: Date) => formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(dt);
/** Restante e dias que faltam para quitar (só para reservas com sinal pago). */
export function prazoDeQuitar(status: string, d: Record<string, string>, totalLinha: number, hoje = new Date()) {
  const total = numeroBr(d["Total da reserva"]) || totalLinha;
  const sinal = numeroBr(d["Sinal (50%)"]);
  if (status !== "Sinal pago") return { restante: 0, quitarAteData: null, diasParaQuitar: null };
  // metade paga em viagem em cima da hora fica sem "Quitar até": vale o dia da viagem, senão ninguém é avisado do restante
  const lim = quitarAteDe(d) ?? inicioViagem(null, String(d.Data ?? ""), hoje);
  const dias = lim ? Math.round((Date.parse(`${diaSP(lim)}T12:00:00Z`) - Date.parse(`${diaSP(hoje)}T12:00:00Z`)) / 86400000) : null;
  return { restante: restanteAPagar(d, total, sinal), quitarAteData: lim ? lim.toISOString() : null, diasParaQuitar: dias };
}

/** Texto e cor do prazo para quitar. */
export function textoPrazoQuitar(dias: number | null): { texto: string; cor: string } {
  if (dias === null) return { texto: "prazo para quitar não definido", cor: "text-slate-500" };
  if (dias < 0) return { texto: `prazo vencido há ${-dias} dia${dias === -1 ? "" : "s"}`, cor: "text-red-700" };
  if (dias === 0) return { texto: "vence hoje", cor: "text-red-700" };
  return { texto: `falta${dias === 1 ? "" : "m"} ${dias} dia${dias === 1 ? "" : "s"}`, cor: dias <= 3 ? "text-red-700" : dias <= 7 ? "text-amber-700" : "text-emerald-700" };
}

/** só aceita links do Google Drive/Docs (vêm da planilha) */
export function linkDrive(url: string): string {
  return /^https:\/\/(drive|docs)\.google\.com\//.test(url) ? url : "";
}

function texto(d: Record<string, unknown>, chave: string): string {
  const v = d?.[chave];
  return v === null || v === undefined ? "" : String(v);
}

/** "30/12" → data aproximada (ano mais próximo de hoje) para ordenar as viagens. */
export function dataAproximada(ddmm: string | null | undefined, referencia = new Date()): number {
  const m = /(\d{1,2})\/(\d{1,2})/.exec(ddmm ?? "");
  if (!m) return Number.MAX_SAFE_INTEGER;
  const d = new Date(referencia.getFullYear(), Number(m[2]) - 1, Number(m[1]));
  if (d.getTime() - referencia.getTime() < -60 * 86_400_000) d.setFullYear(d.getFullYear() + 1);
  return d.getTime();
}

/** Mesma regra das vagas da viagem: criança de colo não conta. Reserva toda cancelada mostra quantos eram. */
function contarLugares(g: LinhaReserva[], v?: ViagemColo) {
  const ativos = g.filter((l) => l.status !== "Cancelada");
  const linhas = ativos.length ? ativos : g;
  const lugares = linhas.filter((l) => {
    const d = (l.dados ?? {}) as Record<string, unknown>;
    const colo = d._crm_colo === true || (!!v && l.valor_passageiro !== null && ehDeColo(regraColo(v), isoDe(d.Nascimento), Number(l.valor_passageiro)));
    return usaVaga({ status: "", colo, assento: d._crm_assento });
  }).length;
  return { lugares, deColo: linhas.length - lugares };
}

export function agruparReservas(linhas: LinhaReserva[], viagens: Record<string, ViagemColo> = {}): Reserva[] {
  const porCodigo = new Map<string, LinhaReserva[]>();
  for (const l of linhas) {
    const g = porCodigo.get(l.codigo) ?? [];
    g.push(l);
    porCodigo.set(l.codigo, g);
  }
  const lista: Reserva[] = [];
  for (const [codigo, g] of porCodigo) {
    g.sort((a, b) => a.ordem - b.ordem);
    const c = g.find((x) => (x.tipo ?? "").startsWith("Contratante")) ?? g[0];
    const d = (c.dados ?? {}) as Record<string, string>;
    const bruto = (c.dados as Record<string, unknown> | null)?._crm_comprovantes;
    const doCrm = (Array.isArray(bruto) ? bruto : []) as { caminho: string; leitura: string; valor?: number | null; parte?: string }[];
    // a leitura do comprovante guardado no CRM vale mais que a anotada pela planilha;
    // refeita pelo valor lido, para um aviso antigo ("enviado como sinal") não ficar depois de pago
    const totalDaReserva = numeroBr(d["Total da reserva"]) || Number(c.total_reserva ?? 0);
    const registros = lerPagamentos(d);
    const lida = leituraAtual(doCrm.at(-1), c.status ?? "", numeroBr(d["Sinal (50%)"]), totalDaReserva, pagouNoCartao(c.pagamento ?? d.Pagamento));
    // não bateu sozinho: vale a soma dos comprovantes, ou o gestor já ter registrado este em Pagamentos
    const resolvida = !lida || lida.startsWith("✓") ? "" : registros.some((p) => p.comprovante === doCrm.at(-1)?.caminho) ? "✓ Registrado em Pagamentos." : conferirSoma(doCrm, totalDaReserva);
    const leitura = resolvida || lida || texto(d, "_comprovante_leitura");
    lista.push({
      codigo,
      recebidoEm: c.recebido_em,
      status: c.status ?? "—",
      viagemId: c.viagem_id ?? `${c.destino}-${c.data_viagem}`,
      destino: c.destino ?? "—",
      dataViagem: c.data_viagem ?? "",
      contratante: c,
      passageiros: g,
      total: Number(c.total_reserva ?? 0),
      oQueFazer: oQueFazerAtual(texto(d, "O que fazer"), c.status ?? "", doCrm.length > 0, c.status === "Sinal pago" ? brl(prazoDeQuitar("Sinal pago", d, Number(c.total_reserva ?? 0)).restante) : ""),
      contrato: texto(d, "Contrato"),
      comprovante: texto(d, "Comprovante do sinal"),
      pixConferido: texto(d, "Pix conferido").toUpperCase() === "TRUE",
      quitarAte: texto(d, "Quitar até"),
      pagarAgora: texto(d, "Pagar agora"),
      parcelas: Math.max(1, Number(texto(d, "Parcelas").replace(/\D/g, "")) || 1),
      rotuloPagamento: rotuloPagamento(c.status ?? "", c.pagamento ?? texto(d, "Pagamento"), Number(texto(d, "Parcelas").replace(/\D/g, "")) || 1),
      comprovanteUrl: linkDrive(texto(d, "_comprovante_url")),
      comprovanteLeitura: leitura,
      leituraTom: /✓/.test(leitura) ? "ok" : leitura ? "alerta" : "",
      comprovantesCrm: doCrm.length,
      ...(() => {
        const cb = (c.dados as Record<string, unknown> | null)?._crm_cobranca as Reserva["cobranca"] | undefined;
        const cobranca = cb && typeof cb === "object" && cb.em ? cb : null;
        // sai sozinha quando a situação muda (comprovante lido, pago, cancelada…) ou some a cobrança
        return { naLoja: (c.dados as Record<string, unknown> | null)?._crm_origem === "loja", cobranca, aResolver: !!cobranca && cobranca.status === (c.status ?? "") && !["Pago", "Cancelada"].includes(c.status ?? "") };
      })(),
      decidir: c.status !== "Pago" && texto(d, "_crm_decidir") === "gestor" ? "gestor" : "",
      decidirTexto: texto(d, "_crm_decidir_texto"),
      contratoEnviadoEm: texto(d, "_crm_contrato_enviado_em"),
      cobradoEm: cobradoEm(d, c.status ?? ""),
      comprovanteCrmUrl: doCrm.length ? `/documento/comprovante?c=${encodeURIComponent(codigo)}` : "",
      comprovantesLista: doCrm.map((x) => ({
        caminho: x.caminho,
        rotulo: `Comprovante${ehParte(x.parte) ? ` · ${TITULO_PARTE[x.parte].toLowerCase()}` : ""}${x.valor ? ` · ${brl(x.valor)}` : ""}`,
        voltarPara: situacaoSemComprovante(doCrm, x.caminho, c.status ?? ""),
      })),
      contratoUrl: linkDrive(texto(d, "_contrato_url")),
      pagamentos: registros.length ? resumoPagamentos(registros, totalDaReserva) : null,
      menores: menoresDaReserva(g),
      aniversariantes: descontosDaReserva(g, Number(viagens[c.viagem_id ?? ""]?.valor ?? 0)),
      ...contarLugares(g, viagens[c.viagem_id ?? ""]),
      ...prazoDeQuitar(c.status ?? "", d, Number(c.total_reserva ?? 0)),
    });
  }
  return lista.sort((a, b) => (b.recebidoEm ?? "").localeCompare(a.recebidoEm ?? ""));
}

export async function listarReservas(filtro?: { clienteIds?: number[] }): Promise<Reserva[]> {
  const supabase = await createClient();
  let q = supabase.from("reservas").select(SELECT).order("recebido_em", { ascending: false }).limit(5000);
  if (filtro?.clienteIds?.length) {
    // todas as linhas das reservas em que o cliente aparece (como contratante ou acompanhante)
    const { data: cods } = await supabase.from("reservas").select("codigo").in("cliente_id", filtro.clienteIds);
    const codigos = [...new Set((cods ?? []).map((x) => x.codigo))];
    if (!codigos.length) return [];
    q = q.in("codigo", codigos);
  }
  const [{ data, error }, { data: vs }] = await Promise.all([q, supabase.from("viagens").select(CAMPOS_COLO)]);
  if (error) throw new Error(`Erro ao carregar reservas: ${error.message}`);
  return agruparReservas(
    (data ?? []).map((l) => ({
      ...(l as unknown as LinhaReserva),
      total_reserva: l.total_reserva === null ? null : Number(l.total_reserva),
      valor_passageiro: l.valor_passageiro === null ? null : Number(l.valor_passageiro),
    })),
    Object.fromEntries(((vs ?? []) as unknown as ViagemColo[]).map((v) => [v.id, v])),
  );
}

export function agruparViagens(reservas: Reserva[]): Viagem[] {
  const m = new Map<string, Viagem>();
  for (const r of reservas) {
    const v = m.get(r.viagemId) ?? {
      id: r.viagemId, destino: r.destino, data: r.dataViagem, reservas: [], passageiros: 0, deColo: 0, confirmados: 0, aguardando: 0, receita: 0,
      pagos: 0, faltaSinal: { pessoas: 0, reservas: 0 }, faltaQuitar: { pessoas: 0, reservas: 0, valor: 0 }, vencidos: { pessoas: 0, reservas: 0 }, aReceber: 0,
    };
    v.reservas.push(r);
    const pessoas = r.lugares;
    if (r.status === "Pago") v.pagos += pessoas;
    else if (r.status === "Sinal pago") {
      if (r.restante > 0) {
        v.faltaQuitar.pessoas += pessoas;
        v.faltaQuitar.reservas += 1;
        v.faltaQuitar.valor += r.restante;
        v.aReceber += r.restante;
      } else v.pagos += pessoas;
    } else if (r.status === "Aguardando sinal") {
      v.faltaSinal.pessoas += pessoas;
      v.faltaSinal.reservas += 1;
      v.aReceber += r.total;
    } else if (r.status === "Prazo vencido") {
      v.vencidos.pessoas += pessoas;
      v.vencidos.reservas += 1;
    }
    if (!SEM_VAGA.includes(r.status)) {
      v.passageiros += r.lugares;
      v.deColo += r.deColo;
      if (r.status === "Pago" || r.status === "Sinal pago") {
        v.confirmados += r.lugares;
        v.receita += r.total;
      } else v.aguardando += r.lugares;
    }
    m.set(r.viagemId, v);
  }
  return [...m.values()].sort((a, b) => dataAproximada(a.data) - dataAproximada(b.data));
}
