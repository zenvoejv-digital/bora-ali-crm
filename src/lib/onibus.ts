/** Divisão dos passageiros em 1 ou 2 ônibus na lista de embarque. Puro. */
import { ocupaBanco } from "@/lib/embarque";

export const LUGARES_ONIBUS = 46;
export type Onibus = 1 | 2;
/** "BA-ABC123-1" (reserva-passageiro) → ônibus */
export type Lugares = Record<string, Onibus>;
type Pax = { codigo: string; ordem: number; assento: string; colo: boolean };

export const chavePax = (p: { codigo: string; ordem: number }) => `${p.codigo}-${p.ordem}`;

/** Só o que é válido (vem do banco como JSON). */
export function lerLugares(v: unknown): Lugares {
  if (!v || typeof v !== "object") return {};
  return Object.fromEntries(Object.entries(v).filter(([, n]) => n === 1 || n === 2)) as Lugares;
}

/** Ônibus de cada passageiro; quem entrou depois numa reserva que já está toda num ônibus vai junto. null = ainda sem ônibus. */
export function onibusDeCada(lista: Pax[], lugares: Lugares): Map<string, Onibus | null> {
  const daReserva = new Map<string, Set<Onibus>>();
  for (const p of lista) {
    const o = lugares[chavePax(p)];
    if (o) daReserva.set(p.codigo, (daReserva.get(p.codigo) ?? new Set()).add(o));
  }
  return new Map(lista.map((p) => {
    const g = daReserva.get(p.codigo);
    return [chavePax(p), lugares[chavePax(p)] ?? (g?.size === 1 ? [...g][0] : null)];
  }));
}

/**
 * Coloca quem ainda está sem ônibus: enche o 1 e depois o 2, na ordem da lista (ponto de embarque), sem separar a reserva.
 * Só separa se o grupo não couber inteiro em nenhum; passou dos dois ônibus, fica sem.
 */
export function distribuir(lista: Pax[], lugares: Lugares, capacidade = LUGARES_ONIBUS): Lugares {
  const atual = onibusDeCada(lista, lugares);
  const usados = { 1: 0, 2: 0 };
  const novo: Lugares = {};
  for (const p of lista) {
    const o = atual.get(chavePax(p));
    if (!o) continue;
    novo[chavePax(p)] = o;
    if (ocupaBanco(p)) usados[o]++;
  }
  const grupos = new Map<string, Pax[]>();
  for (const p of lista) if (!novo[chavePax(p)]) grupos.set(p.codigo, [...(grupos.get(p.codigo) ?? []), p]);
  const por = (p: Pax, o: Onibus) => {
    novo[chavePax(p)] = o;
    if (ocupaBanco(p)) usados[o]++;
  };
  for (const g of grupos.values()) {
    const precisa = g.filter(ocupaBanco).length;
    const inteiro = ([1, 2] as const).find((o) => usados[o] + precisa <= capacidade);
    for (const p of g) {
      const o = inteiro ?? ([1, 2] as const).find((x) => !ocupaBanco(p) || usados[x] < capacidade);
      if (o) por(p, o);
    }
  }
  return novo;
}
