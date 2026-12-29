"use client";

import { useTransition } from "react";
import { CircleCheck, FileSignature, MessageCircle } from "lucide-react";
import { chaveCobranca, chaveContrato, marcarEnvio, useTrava } from "@/components/trava-envio";
import { diaHora } from "@/lib/trava-envio";
import { marcarCobrancaResolvida, registrarCobranca, registrarEnvioContrato } from "./actions";

/** Botão que abre o WhatsApp com a cobrança e põe a reserva na aba "A resolver". Depois de cobrar, fica desativado por 24 horas. */
export function BotaoCobrar({ codigo, tipo, status, cobradoEm, href, children, className }: { codigo: string; tipo: "restante" | "total" | "sinal"; status: string; cobradoEm: string; href: string; children: React.ReactNode; className?: string }) {
  const chave = chaveCobranca(codigo, status);
  const { em, ate } = useTrava(chave, cobradoEm);
  const classe = className ?? "botao-primario text-sm";
  if (ate) {
    return (
      <button type="button" disabled title={`Cobrado em ${diaHora(em)}. Libera em ${diaHora(ate)}.`} className={`${classe} cursor-not-allowed opacity-50`}>
        <MessageCircle className="size-4" aria-hidden /> {children}
      </button>
    );
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={() => { marcarEnvio(chave); void registrarCobranca(codigo, tipo); }} className={classe}>
      <MessageCircle className="size-4" aria-hidden /> {children}
    </a>
  );
}

/** Manda a confirmação com o contrato pelo WhatsApp; depois de mandar, fica desativado por 24 horas. */
export function BotaoContrato({ codigo, link, enviadoEm, rotulo = "Enviar contrato", grande }: { codigo: string; link: string; enviadoEm: string; rotulo?: string; grande?: boolean }) {
  const chave = chaveContrato(codigo);
  const { em, ate } = useTrava(chave, enviadoEm);
  const icone = <FileSignature className={grande ? "size-4" : "size-3.5"} aria-hidden />;
  if (ate) {
    return (
      <button type="button" disabled className="inline-flex cursor-not-allowed items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-600">
        {icone} Contrato enviado {diaHora(em)} · libera {diaHora(ate)}
      </button>
    );
  }
  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => { marcarEnvio(chave); void registrarEnvioContrato(codigo); }}
      className={grande ? "botao-primario" : "inline-flex items-center gap-1 rounded-lg bg-primaria px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"}
    >
      {icone} {em && !grande ? "Reenviar contrato" : rotulo}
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
