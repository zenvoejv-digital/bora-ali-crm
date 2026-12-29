/**
 * Preço de cada passageiro (mesma regra do site): criança de colo isenta, faixas infantis da viagem
 * e 10% de desconto para quem faz aniversário no mês do passeio. Puro.
 */
import type { FaixaCrianca } from "@/lib/viagens";

export const ISENTA_ATE_PADRAO = 4;
export const DESCONTO_NIVER_PCT = 10;

export type ViagemPreco = { valor: number; dataIda?: string; data: string; criancas?: { isentaAte: number | null; faixas: FaixaCrianca[] } };

export function dataDaViagem(v: ViagemPreco, hoje = new Date()): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.dataIda ?? "");
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  const t = /(\d{1,2})(?:\D+\d{1,2})?\/(\d{1,2})/.exec(v.data);
  if (!t) return hoje;
  const d = new Date(hoje.getFullYear(), +t[2] - 1, +t[1]);
  if (d.getTime() - hoje.getTime() < -60 * 86_400_000) d.setFullYear(d.getFullYear() + 1);
  return d;
}

export function idadeNaViagem(nascIso: string, v: ViagemPreco): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(nascIso || "");
  if (!m) return null;
  const d = dataDaViagem(v);
  let a = d.getFullYear() - +m[1];
  if (d.getMonth() + 1 < +m[2] || (d.getMonth() + 1 === +m[2] && d.getDate() < +m[3])) a--;
  return a;
}

export function idadeHoje(nascIso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(nascIso || "");
  if (!m) return null;
  const h = new Date();
  let a = h.getFullYear() - +m[1];
  if (h.getMonth() + 1 < +m[2] || (h.getMonth() + 1 === +m[2] && h.getDate() < +m[3])) a--;
  return a;
}

/** Até que idade a criança vai no colo, sem pagar (-1: a viagem não tem). */
export function isentaAteDa(v: ViagemPreco): number {
  const cri = v.criancas ?? { isentaAte: null, faixas: [] };
  return cri.isentaAte != null ? cri.isentaAte : (cri.faixas ?? []).length ? -1 : ISENTA_ATE_PADRAO;
}

/** Criança de colo: não paga e está na idade isenta da viagem (cortesia de adulto, R$ 0, continua usando vaga). */
export function ehDeColo(v: ViagemPreco, nascIso: string, valor: number): boolean {
  const idade = idadeNaViagem(nascIso, v);
  return !(valor > 0) && idade != null && idade >= 0 && idade <= isentaAteDa(v);
}

export type Preco = { valor: number; rotulo: string; isento?: boolean; niver?: boolean };

export function precoPassageiro(v: ViagemPreco, nascIso: string): Preco {
  const idade = idadeNaViagem(nascIso, v);
  if (idade == null || idade < 0) return { valor: v.valor, rotulo: "preencha a data de nascimento" };
  const cri = v.criancas ?? { isentaAte: null, faixas: [] };
  const faixas = cri.faixas ?? [];
  const isentaAte = isentaAteDa(v);
  const anos = `${idade} ${idade === 1 ? "ano" : "anos"}`;
  let p: Preco = { valor: v.valor, rotulo: idade < 12 ? `criança, valor integral (${anos})` : "valor integral" };
  if (idade <= isentaAte) return { valor: 0, rotulo: `criança de colo, isenta (${anos})`, isento: true };
  for (const f of faixas) {
    if (idade < f.de || idade > f.ate) continue;
    if (f.percentual != null) p = { valor: Math.round(v.valor * (100 - f.percentual)) / 100, rotulo: `criança com ${f.percentual}% de desconto (${anos})` };
    else p = { valor: +(f.valor ?? 0) || 0, rotulo: +(f.valor ?? 0) ? `tarifa infantil (${anos})` : `isento (${anos})`, isento: !+(f.valor ?? 0) };
    break;
  }
  const nasc = /^(\d{4})-(\d{2})/.exec(nascIso);
  if (p.valor > 0 && nasc && +nasc[2] === dataDaViagem(v).getMonth() + 1) {
    return { valor: Math.round(p.valor * (100 - DESCONTO_NIVER_PCT)) / 100, rotulo: `${p.rotulo} · 🎂 ${DESCONTO_NIVER_PCT}% de aniversário`, niver: true };
  }
  return p;
}

/** Faltando 10 dias ou menos: só valor total. */
export function soValorTotal(v: ViagemPreco): boolean {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return (dataDaViagem(v).getTime() - hoje.getTime()) / 86_400_000 <= 10;
}
