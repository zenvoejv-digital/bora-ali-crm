"use client";

import { useSyncExternalStore } from "react";
import type { ResumoLembretes } from "@/lib/lembretes";

// Guarda o último resumo de lembretes no navegador, para o sino e o menu mostrarem o mesmo número.
let atual: ResumoLembretes | null = null;
const ouvintes = new Set<() => void>();

export function publicarLembretes(r: ResumoLembretes) {
  atual = r;
  ouvintes.forEach((f) => f());
}

function assinar(f: () => void) {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}

export function useLembretes(inicial: ResumoLembretes | null): ResumoLembretes | null {
  const r = useSyncExternalStore(
    assinar,
    () => atual,
    () => null,
  );
  return r ?? inicial;
}
