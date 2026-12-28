/**
 * Mudar o valor de cada passageiro numa reserva já feita: recalcula o total, o sinal e o restante,
 * e confere de novo os comprovantes que não tinham batido. Puro: testável sem banco.
 */
import { conferirValor, ehParte, pagouNoCartao, partePeloValor } from "@/lib/comprovante";
import { brl, numeroBr } from "@/lib/contrato";

export const VALOR_MAX = 100_000;
const cent = (v: number) => Math.round(v * 100) / 100;

/** Valor digitado ("230", "230,00", "1.300,00", "R$ 230.50") → número; null se não der para entender. */
export function lerValorDigitado(v: string): number | null {
  const s = String(v ?? "").replace(/R\$|\s/g, "");
  let n: number;
  if (/^\d+(,\d{1,2})?$/.test(s) || /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) n = Number(s.replace(/\./g, "").replace(",", "."));
  else if (/^\d+\.\d{1,2}$/.test(s)) n = Number(s);
  else return null;
  return n <= VALOR_MAX ? n : null;
}

export type LinhaValor = { ordem: number; tipo: string | null; status: string | null; dados: Record<string, unknown> };
export type ValoresCalculados = { valores: Record<number, number>; total: number; sinal: number; sinalPago: boolean };

/** Total = soma de quem não foi cancelado. Sinal já pago não muda (é o que o cliente pagou); sem pagamento, volta a ser 50%. */
export function calcularValores(linhas: LinhaValor[], novos: Record<number, number>): ({ ok: true } & ValoresCalculados) | { ok: false; erro: string } {
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  if (!c) return { ok: false, erro: "Reserva sem contratante." };
  const valores: Record<number, number> = {};
  for (const l of linhas) if (l.status !== "Cancelada" || l === c) valores[l.ordem] = novos[l.ordem] ?? numeroBr(l.dados["Valor do passageiro"]);
  const total = cent(Object.values(valores).reduce((s, v) => s + v, 0));
  const sinalPago = c.status === "Sinal pago" || c.status === "Pago" || !!(c.dados._crm_pago_em || String(c.dados["Sinal pago em"] ?? ""));
  const sinal = sinalPago ? numeroBr(c.dados["Sinal (50%)"]) : cent(total / 2);
  if (sinalPago && total < sinal) return { ok: false, erro: `O total ficaria ${brl(total)}, menor que o sinal já pago (${brl(sinal)}).` };
  return { ok: true, valores, total, sinal, sinalPago };
}

type Comprovante = { leitura: string; valor: number | null; parte?: string };

/** Comprovante que não tinha batido e agora bate com os valores novos. Os que já conferiam ficam como estão. */
export function reconferirComprovantes<T extends Comprovante>(lista: T[], v: Pick<ValoresCalculados, "sinal" | "total" | "sinalPago">, pagamento: unknown): { lista: T[]; ultimaMudou: string } {
  const cartao = pagouNoCartao(pagamento);
  let ultimaMudou = "";
  const nova = lista.map((x, i) => {
    if (x.valor == null || String(x.leitura ?? "").startsWith("✓")) return x;
    const parte = ehParte(x.parte) ? x.parte : partePeloValor([x.valor], v.sinal, v.total, v.sinalPago, cartao) ?? undefined;
    const leitura = conferirValor([x.valor], v.sinal, v.total, parte, cartao).texto;
    if (i === lista.length - 1) ultimaMudou = leitura;
    return { ...x, leitura, ...(parte ? { parte } : {}) };
  });
  return { lista: nova, ultimaMudou };
}
