"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { travadoAte } from "@/lib/trava-envio";

// A mesma reserva aparece em vários quadros: um clique desativa todos os botões dela na hora, sem esperar o servidor.
const enviados = new Map<string, number>();
const ouvintes = new Set<() => void>();
const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
};

/** Chama depois do clique: o link precisa abrir o WhatsApp antes de o botão sair da tela. */
export function marcarEnvio(chave: string) {
  const t = Date.now();
  setTimeout(() => {
    enviados.set(chave, t);
    ouvintes.forEach((f) => f());
  }, 0);
}

export const chaveCobranca = (codigo: string, status: string) => `cobranca:${codigo}:${status === "Sinal pago" ? "restante" : "sinal"}`;
export const chaveContrato = (codigo: string) => `contrato:${codigo}`;

/** `em`: horário do último envio; `ate`: quando libera (0 = liberado). */
export function useTrava(chave: string, emServidor = ""): { em: number; ate: number } {
  const local = useSyncExternalStore(assinar, () => enviados.get(chave) ?? 0, () => 0);
  const [agora, setAgora] = useState(() => Date.now());
  const em = Math.max(local, Date.parse(emServidor) || 0);
  const ate = travadoAte(em, Math.max(agora, local));
  useEffect(() => {
    if (!ate) return;
    const t = setInterval(() => setAgora(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [ate]);
  return { em, ate };
}
