/**
 * Contrato da reserva (porta do Apps Script: dadosContrato_, contratoHtml_, prazoQuitacao_, assinarContrato_).
 * Puro: recebe as linhas da reserva (tabela reservas) e a viagem da agenda.
 */
import { CLAUSULAS, CLAUSULA_IMAGEM, DECLARACAO_FINAL } from "@/lib/contrato-texto";
import type { ViagemAgenda } from "@/lib/viagens";
import { formatoData } from "@/lib/intl";

export const NOME_AGENCIA = "Bora Ali Excursões";
export const CNPJ_AGENCIA = "31.895.417/0001-93";
export const ENDERECO_AGENCIA = "Marechal Deodoro, 1117 – Vila Nova, Salto/SP.";
export const TELEFONES_AGENCIA = "(11) 97488-2023 | (11) 99538-3275";
export const CIDADE_CONTRATO = "Salto/SP";
export const INCLUSOS_PADRAO = "Transporte rodoviário de ida e volta.";
export const NAO_INCLUSOS_PADRAO = 'Alimentação, ingressos, passeios opcionais e despesas pessoais, salvo quando informado em "Serviços inclusos".';
export const DIAS_ANTES_QUITAR = 10;
export const DIAS_QUITAR_RESERVA_EM_CIMA = 2;
export const SITE_URL = "https://boraaliexcursoes.com.br";
const MES_EXTENSO = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export type LinhaReserva = {
  codigo: string;
  ordem: number;
  status: string | null;
  tipo: string | null;
  nome: string | null;
  viagem_id: string | null;
  total_reserva: number | string | null;
  dados: Record<string, unknown>;
};

export const esc = (t: unknown) =>
  String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
export const normNome = (t: string) =>
  String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
const txt = (d: Record<string, unknown>, k: string) => String(d[k] ?? "").trim();

/** "R$ 1.300,00" → 1300 */
export function numeroBr(v: unknown): number {
  if (typeof v === "number") return v;
  const s = String(v ?? "").replace(/[^\d,.-]/g, "");
  if (!s) return 0;
  const n = s.includes(",") ? Number(s.replace(/\./g, "").replace(",", ".")) : Number(s);
  return Number.isFinite(n) ? n : 0;
}
export const brl = (v: number) => `R$ ${(Math.round(v * 100) / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;

// ---------- datas em São Paulo (sem horário de verão desde 2019) ----------
export const dataSP = (y: number, m: number, d: number, h = 0, mi = 0, s = 0) =>
  new Date(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}:${String(s).padStart(2, "0")}-03:00`);
const partesSP = (d: Date) => {
  const [y, m, dd] = formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(d).split("-").map(Number);
  return { y, m, d: dd };
};
export const fmtDataSP = (d: Date) => formatoData("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
export const fmtDataHoraSP = (d: Date, segundos = false) =>
  formatoData("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", ...(segundos ? { second: "2-digit" } : {}), hourCycle: "h23" })
    .format(d)
    .replace(",", " às");

/** "dd/MM/yyyy" ou "dd/MM/yyyy HH:mm" (como a planilha mostra) → Date em SP */
export function lerDataBr(v: unknown): Date | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(String(v ?? "").trim());
  if (!m) return null;
  return dataSP(+m[3], +m[2], +m[1], m[4] ? +m[4] : 23, m[5] ? +m[5] : m[4] ? 0 : 59);
}

/** Início da viagem: pela agenda; sem ela, pelo texto "02/01" com o ano mais perto de hoje. */
export function inicioViagem(viagem: Pick<ViagemAgenda, "data_ida"> | null, dataTexto: string, hoje = new Date()): Date | null {
  if (viagem?.data_ida) {
    const [y, m, d] = viagem.data_ida.split("-").map(Number);
    return dataSP(y, m, d);
  }
  const t = /(\d{1,2})\/(\d{1,2})/.exec(dataTexto || "");
  if (!t) return null;
  const dia = +t[1], mes = +t[2];
  let y = partesSP(hoje).y;
  const meio = 183 * 86400000;
  const cand = dataSP(y, mes, dia).getTime() - hoje.getTime();
  if (cand < -meio) y++;
  else if (cand > meio) y--;
  return dataSP(y, mes, dia);
}

/** Prazo para quitar: 10 dias antes da viagem; quem reserva em cima tem 2 dias, sem passar da véspera. Menos de 1 dia: sem cancelamento automático. */
export function prazoQuitacao(base: Date, inicio: Date | null): Date | null {
  if (!inicio) return null;
  const fimDoDia = (d: Date) => {
    const p = partesSP(d);
    return dataSP(p.y, p.m, p.d, 23, 59);
  };
  let lim = fimDoDia(new Date(inicio.getTime() - DIAS_ANTES_QUITAR * 86400000));
  if (lim <= base) {
    lim = fimDoDia(new Date(base.getTime() + DIAS_QUITAR_RESERVA_EM_CIMA * 86400000));
    const vespera = fimDoDia(new Date(inicio.getTime() - 86400000));
    if (lim > vespera) lim = vespera;
  }
  return lim.getTime() - base.getTime() >= 86400000 ? lim : null;
}

export function textoQuitacao(lim: Date | null): string {
  if (!lim) return "Até o dia do embarque.";
  return `Até ${fmtDataSP(lim)} (${DIAS_ANTES_QUITAR} dias antes da viagem). Se o restante não for pago até essa data, a reserva é cancelada automaticamente e a vaga é liberada.`;
}

/** Quitar até: o do CRM, senão o da planilha. */
export function quitarAte(dados: Record<string, unknown>): Date | null {
  const crm = Date.parse(String(dados._crm_quitar_ate ?? ""));
  if (Number.isFinite(crm)) return new Date(crm);
  return lerDataBr(dados["Quitar até"]);
}

/** Faltando 10 dias ou menos para a viagem (ou já passou): não existe sinal, e no site só Pix à vista. */
export function viagemEmCima(inicio: Date | null, agora = new Date()): boolean {
  return !!inicio && (inicio.getTime() - agora.getTime()) / 86400000 <= DIAS_ANTES_QUITAR;
}

export type DadosContrato = {
  codigo: string;
  status: string;
  atendente: string;
  nome: string;
  cpf: string;
  telefone: string;
  menor: string;
  destino: string;
  data: string;
  embarque: string;
  passageiros: string[];
  qtd: number;
  total: string;
  forma: string;
  quitacao: string;
  inclusos: string;
  naoInclusos: string;
  grupoMinimo: string;
  assinadoEm: string | null;
};

export function contratante(linhas: LinhaReserva[]) {
  return linhas.find((l) => /^Contratante/.test(l.tipo ?? "")) ?? null;
}

export function dadosContrato(linhas: LinhaReserva[], viagem: ViagemAgenda | null, diaSemana = ""): DadosContrato | null {
  const ativas = linhas.filter((l) => l.status !== "Cancelada");
  const c = ativas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  if (!c) return null;
  const d = c.dados;
  const resp = txt(d, "Contratante é (menor)") && txt(d, "Responsável (nome)");
  const total = numeroBr(d["Total da reserva"]) || numeroBr(c.total_reserva);
  const sinal = numeroBr(d["Sinal (50%)"]);
  const forma = txt(d, "Pagamento") || "Pix";
  const parc = txt(d, "Parcelas");
  const pagoEmTxt = String(d._crm_pago_em ?? "") ? fmtDataSP(new Date(String(d._crm_pago_em))) : txt(d, "Sinal pago em").split(" ")[0];
  const pagoEm = pagoEmTxt ? ` em ${pagoEmTxt}` : "";
  const parcTxt = parc && parc !== "1" ? ` (${parc}x)` : "";
  const status = c.status ?? "";
  const formaTxt =
    status === "Pago"
      ? `${forma}${parcTxt} · pagamento total confirmado${pagoEm}`
      : `${forma}${parcTxt} · sinal de ${brl(sinal)} pago${pagoEm} + restante de ${brl(total - sinal)}`;
  const destino = txt(d, "Destino") || c.dados.Destino;
  const local = viagem?.local ?? "";
  return {
    codigo: c.codigo,
    status,
    atendente: txt(d, "WhatsApp que recebeu").replace(/\D/g, ""),
    nome: resp ? txt(d, "Responsável (nome)") : txt(d, "Nome") || (c.nome ?? ""),
    cpf: resp ? txt(d, "Responsável (CPF)") : txt(d, "CPF"),
    telefone: resp ? txt(d, "Responsável (telefone)") || txt(d, "Telefone") : txt(d, "Telefone"),
    menor: resp ? txt(d, "Nome") || (c.nome ?? "") : "",
    destino: `${destino}${local && local.toLowerCase() !== String(destino).toLowerCase() ? ` (${local})` : ""}`,
    data: `${txt(d, "Data")}${diaSemana ? ` · ${diaSemana}` : ""}`,
    embarque: txt(d, "Embarque"),
    passageiros: ativas.sort((a, b) => a.ordem - b.ordem).map((l) => txt(l.dados, "Nome") || (l.nome ?? "")),
    qtd: ativas.length,
    total: brl(total),
    forma: formaTxt,
    quitacao: status === "Pago" ? `Quitado${pagoEm}.` : textoQuitacao(quitarAte(d)),
    inclusos: viagem?.inclusos || INCLUSOS_PADRAO,
    naoInclusos: viagem?.nao_inclusos || NAO_INCLUSOS_PADRAO,
    grupoMinimo: viagem?.grupo_minimo ? String(viagem.grupo_minimo) : "",
    assinadoEm: String(d._crm_contrato_em ?? "") || lerDataBr(d["Contrato assinado em"])?.toISOString() || null,
  };
}

export function contratoHtml(d: DadosContrato): string {
  const campo = (rot: string, val: unknown) => `<p class="ct-campo"><b>${rot}:</b> ${esc(val)}</p>`;
  let h =
    '<div class="ct">' +
    '<h1 class="ct-t">BORA ALI EXCURSÕES</h1><p class="ct-st">CONTRATO DE PRESTAÇÃO DE SERVIÇOS TURÍSTICOS<br>PACOTE RODOVIÁRIO</p>' +
    `<p class="ct-cod">Reserva ${esc(d.codigo)}</p>` +
    campo("CONTRATADA", `BORA ALI EXCURSÕES | CNPJ: ${CNPJ_AGENCIA}`) +
    campo("Endereço", ENDERECO_AGENCIA) +
    campo("Telefones", TELEFONES_AGENCIA) +
    campo("CONTRATANTE", d.nome + (d.menor ? ` (responsável legal por ${d.menor})` : "")) +
    campo("CPF", d.cpf || "—") +
    campo("Telefone", d.telefone || "—") +
    '<h2 class="ct-s">DADOS DA VIAGEM</h2>' +
    campo("Destino", d.destino) +
    campo("Data da viagem", d.data) +
    campo("Quantidade de passageiros", d.qtd) +
    campo("Passageiros", d.passageiros.join(", ")) +
    (d.embarque ? campo("Embarque", d.embarque) : "") +
    campo("Valor total", d.total) +
    campo("Forma de pagamento", d.forma) +
    campo("Prazo de quitação", d.quitacao) +
    campo("Serviços inclusos", d.inclusos) +
    campo("Serviços não inclusos", d.naoInclusos);
  for (const [titulo, texto] of CLAUSULAS) {
    h += `<h2 class="ct-s">${titulo}</h2><p>${esc(texto).replace("{GRUPO}", d.grupoMinimo ? `<b>${esc(d.grupoMinimo)}</b>` : "<b>(número informado pela agência)</b>")}</p>`;
  }
  h += `<h2 class="ct-s">${CLAUSULA_IMAGEM.titulo}</h2><p>${CLAUSULA_IMAGEM.texto}</p><p>${DECLARACAO_FINAL}</p></div>`;
  return h;
}

export const CSS_CONTRATO =
  "body{font-family:Arial,Helvetica,sans-serif;font-size:10.5pt;line-height:1.45;color:#111;max-width:780px;margin:24px auto;padding:0 16px}" +
  ".ct-t{text-align:center;font-size:15pt;margin:0}.ct-st{text-align:center;font-weight:bold;margin:2px 0 4px}.ct-cod{text-align:center;color:#55657A;margin:0 0 10px}" +
  ".ct-s{font-size:10.5pt;margin:12px 0 3px}.ct-campo{margin:1px 0}p{margin:0 0 4px;text-align:justify}" +
  ".barra{position:sticky;top:0;background:#0A4D8C;color:#fff;padding:10px 14px;border-radius:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:10pt}" +
  ".barra button{background:#F47B20;color:#fff;border:0;border-radius:8px;padding:8px 12px;font-weight:bold;cursor:pointer}" +
  "@media print{.barra{display:none}body{margin:0;max-width:none}}";

/** O nome digitado precisa bater com o do contratante (primeiro e último nome, sem acento). */
export function nomeConfere(digitado: string, contratante: string): boolean {
  const a = normNome(digitado).split(" ");
  const b = normNome(contratante).split(" ");
  return a.length >= 2 && a[0] === b[0] && a[a.length - 1] === b[b.length - 1];
}

/** Documento assinado (o que fica guardado): contrato + assinatura + registro eletrônico. */
export function contratoAssinadoHtml(
  d: DadosContrato,
  corpo: string,
  a: { png: string; nomeDigitado: string; quando: Date; ua: string; hash: string },
): string {
  const p = partesSP(a.quando);
  const assin =
    '<div style="page-break-inside:avoid;margin-top:16px">' +
    `<p>${CIDADE_CONTRATO}, ${p.d} de ${MES_EXTENSO[p.m - 1]} de ${p.y}.</p>` +
    `<div style="page-break-inside:avoid;margin-top:10px"><img src="${a.png}" alt="Assinatura" style="max-width:240px;max-height:100px"><br>` +
    `______________________________________<br>Assinatura do contratante<br><b>${esc(d.nome)}</b></div>` +
    `<div style="page-break-inside:avoid;margin-top:26px">______________________________________<br>BORA ALI EXCURSÕES<br>CNPJ ${CNPJ_AGENCIA}</div></div>` +
    '<div style="page-break-inside:avoid;margin-top:22px;border:1px solid #9fb3c8;border-radius:6px;padding:10px 12px;font-size:9pt;color:#33445A">' +
    "<b>Registro da assinatura eletrônica</b><br>" +
    `Assinado pelo site em ${fmtDataHoraSP(a.quando, true)} (horário de Brasília), pelo link exclusivo da reserva ${esc(d.codigo)} enviado ao WhatsApp ${esc(d.telefone)}.<br>` +
    `Nome digitado: ${esc(a.nomeDigitado)} · CPF do cadastro: ${esc(d.cpf || "—")}<br>` +
    "Aceite dos termos: sim<br>" +
    `Navegador: ${esc(a.ua.slice(0, 220))}<br>` +
    `Código de conferência do texto (SHA-256): ${a.hash}</div>`;
  return (
    '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    `<title>Contrato ${esc(d.codigo)} · ${NOME_AGENCIA}</title><meta name="robots" content="noindex"><style>${CSS_CONTRATO}</style></head><body>` +
    `<div class="barra"><span>Contrato assinado · reserva ${esc(d.codigo)}</span><button onclick="print()">Salvar em PDF / imprimir</button></div>` +
    corpo +
    assin +
    "</body></html>"
  );
}

export async function sha256Hex(texto: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Página do site onde o cliente vê a reserva, paga o restante pelo Pix e anexa o comprovante. */
/** Link do site que abre "Minhas reservas" pronta para pagar; `valor = "total"` pede o valor inteiro (reserva ainda sem sinal). */
export const linkPagarSite = (codigo: string, k: string, valor?: "total") => `${SITE_URL}/?pagar=${encodeURIComponent(codigo)}&k=${encodeURIComponent(k)}${valor ? `&valor=${valor}` : ""}`;
export const linkContratoSite = (codigo: string, k: string) => `${SITE_URL}/contrato?c=${encodeURIComponent(codigo)}&k=${encodeURIComponent(k)}`;
