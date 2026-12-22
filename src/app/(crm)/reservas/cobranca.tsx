"use client";

import { useTransition } from "react";
import { CircleCheck, MessageCircle } from "lucide-react";
import { marcarCobrancaResolvida, registrarCobranca } from "./actions";

/** Botão que abre o WhatsApp com a cobrança e põe a reserva na aba "A resolver". */
export function BotaoCobrar({ codigo, tipo, href, children, className }: { codigo: string; tipo: "restante" | "total" | "sinal"; href: string; children: React.ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={() => void registrarCobranca(codigo, tipo)} className={className ?? "botao-primario text-sm"}>
      <MessageCircle className="size-4" aria-hidden /> {children}
    </a>
  );
}

/** Tira a reserva de "A resolver" (o cliente respondeu, combinou outra data…). */
export function BotaoResolvido({ codigo }: { codigo: string }) {
  const [salvando, iniciar] = useTransition();
  return (
    <button
      type="button"
      disabled={salvando}
      onClick={() => iniciar(async () => { await marcarCobrancaResolvida(codigo); })}
      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
    >
      <CircleCheck className="size-3.5" aria-hidden /> {salvando ? "Salvando…" : "Resolvido"}
    </button>
  );
}
