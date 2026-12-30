/** O que já entrou e o que ainda vai entrar de cada reserva (Pix, dinheiro e parcelas do cartão). Puro. */
import { formatoData } from "@/lib/intl";

export const FORMAS = ["Pix", "Cartão de crédito", "Cartão de débito", "Dinheiro"] as const;
export type Forma = (typeof FORMAS)[number];
export const MAX_PARCELAS = 24;

/** datas em "AAAA-MM-DD" */
export type Parcela = { n: number; valor: number; vence: string; recebida?: string; por?: string };
export type Pagamento = {
  id: string; forma: Forma; valor: number; em: string; por: string;
  /** só no cartão parcelado; sem parcelas, o valor já entrou todo */
  parcelas?: Parcela[];
  /** comprovante guardado no CRM que deu origem ao registro */
  comprovante?: string;
};

export type ResumoPagamentos = {
  entrou: number; aEntrar: number; falta: number;
  parcelas: number; recebidas: number; atrasadas: number; valorAtrasado: number;
  proxima: (Parcela & { pagamento: string; de: number }) | null;
};

const cent = (v: number) => Math.round(v * 100) / 100;
export const hojeSP = (d = new Date()) => formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
export const dataValida = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;

/** Mesmo dia, n meses depois (31/01 + 1 mês = 28/02). */
export function somarMeses(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + n, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

/** Divide sem perder centavo: a diferença vai na primeira parcela. */
export function gerarParcelas(valor: number, quantas: number, primeira: string): Parcela[] {
  const centavos = Math.round(valor * 100);
  const base = Math.floor(centavos / quantas);
  return Array.from({ length: quantas }, (_, i) => ({ n: i + 1, valor: (i ? base : centavos - base * (quantas - 1)) / 100, vence: somarMeses(primeira, i) }));
}

export function lerPagamentos(dados: Record<string, unknown> | null | undefined): Pagamento[] {
  const l = dados?._crm_pagamentos;
  return Array.isArray(l) ? (l as Pagamento[]).filter((p) => p && typeof p.id === "string" && Number(p.valor) > 0) : [];
}

export function resumoPagamentos(lista: Pagamento[], total: number, hoje = hojeSP()): ResumoPagamentos {
  let entrou = 0;
  let aEntrar = 0;
  let atrasadas = 0;
  let valorAtrasado = 0;
  let recebidas = 0;
  let parcelas = 0;
  let proxima: ResumoPagamentos["proxima"] = null;
  for (const p of lista) {
    if (!p.parcelas?.length) {
      entrou += p.valor;
      continue;
    }
    for (const x of p.parcelas) {
      parcelas++;
      if (x.recebida) {
        recebidas++;
        entrou += x.valor;
        continue;
      }
      aEntrar += x.valor;
      if (x.vence < hoje) {
        atrasadas++;
        valorAtrasado += x.valor;
      }
      if (!proxima || x.vence < proxima.vence) proxima = { ...x, pagamento: p.id, de: p.parcelas.length };
    }
  }
  return { entrou: cent(entrou), aEntrar: cent(aEntrar), falta: Math.max(0, cent(total - entrou - aEntrar)), parcelas, recebidas, atrasadas, valorAtrasado: cent(valorAtrasado), proxima };
}

/** Quanto cobrar de quem pagou o sinal: desconta o que já foi registrado, e nunca cobra mais que o restante de sempre. */
export function restanteAPagar(dados: Record<string, unknown>, total: number, sinal: number): number {
  const lista = lerPagamentos(dados);
  const normal = cent(total - sinal);
  return lista.length ? Math.min(normal, resumoPagamentos(lista, total).falta) : normal;
}
