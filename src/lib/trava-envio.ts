/** Cobrança e contrato pelo WhatsApp: depois de mandar, o botão fica desativado por 24 horas. Puro. */
import { formatoData } from "@/lib/intl";

export const TRAVA_ENVIO_MS = 24 * 60 * 60 * 1000;

/** Até quando (ms) o botão fica desativado; 0 = liberado. */
export function travadoAte(em: string | number | null | undefined, agora: number): number {
  const t = typeof em === "number" ? em : Date.parse(em ?? "");
  if (!t || Number.isNaN(t)) return 0;
  return agora < t + TRAVA_ENVIO_MS ? t + TRAVA_ENVIO_MS : 0;
}

/** "29/12 às 15:48" (horário de Brasília) */
export function diaHora(ms: number): string {
  const d = new Date(ms);
  const dia = formatoData("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(d);
  const hora = formatoData("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(d);
  return `${dia} às ${hora}`;
}

/**
 * Quando a pessoa foi cobrada pela última vez (ISO), ou "" se a cobrança já não vale: quem foi cobrado do sinal
 * e pagou pode ser cobrado do restante na hora. Usa o histórico, que continua mesmo depois do "Resolvido".
 */
export function cobradoEm(dados: Record<string, unknown> | null | undefined, status: string): string {
  const historico = Array.isArray(dados?._crm_cobrancas) ? (dados._crm_cobrancas as unknown[]) : [];
  const c = (historico.at(-1) ?? dados?._crm_cobranca) as { em?: string; status?: string } | undefined;
  if (!c || typeof c !== "object" || !c.em) return "";
  if (status === "Sinal pago" && c.status !== "Sinal pago") return "";
  return String(c.em);
}
