import { formatoData, formatoNumero } from "@/lib/intl";
const moeda = formatoNumero("pt-BR", { style: "currency", currency: "BRL" });
const numero = formatoNumero("pt-BR");

export const formatarMoeda = (v: number | null | undefined) => (v === null || v === undefined ? "—" : moeda.format(v));
export const formatarNumero = (v: number) => numero.format(v);

/** "há 3 dias", "hoje", "ontem" — no fuso de São Paulo. */
export function tempoRelativo(iso: string, agora = new Date()): string {
  const dia = (d: Date) =>
    formatoData("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const a = new Date(`${dia(new Date(iso))}T00:00:00Z`).getTime();
  const b = new Date(`${dia(agora)}T00:00:00Z`).getTime();
  const dias = Math.round((b - a) / 86_400_000);
  if (dias <= 0) return "hoje";
  if (dias === 1) return "ontem";
  if (dias < 30) return `há ${dias} dias`;
  const meses = Math.floor(dias / 30);
  return meses === 1 ? "há 1 mês" : `há ${meses} meses`;
}

export function formatarData(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  return formatoData("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}
