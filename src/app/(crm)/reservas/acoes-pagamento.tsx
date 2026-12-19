"use client";

import { useActionState, useState, useTransition } from "react";
import { CircleCheck, Paperclip } from "lucide-react";
import { anexarComprovante, mudarStatusReserva } from "./actions";

/** Anexar o comprovante e marcar como pago direto da lista (o envio pelo site continua igual). */
export function AcoesPagamento({
  codigo,
  status,
  podeMudar,
}: {
  codigo: string;
  status: string;
  podeMudar: boolean;
}) {
  const [estado, enviar, enviando] = useActionState(anexarComprovante, null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [salvando, iniciar] = useTransition();
  const pendente = status === "Prazo vencido" || status === "Aguardando sinal";
  const parteSugerida = status === "Sinal pago" ? "restante" : "sinal";

  function marcar(novo: "Sinal pago" | "Pago") {
    if (
      !window.confirm(
        `Marcar a reserva ${codigo} como "${novo}"?${status === "Prazo vencido" ? " A vaga volta a contar." : ""}`,
      )
    )
      return;
    setMsg(null);
    iniciar(async () => {
      const r = await mudarStatusReserva(codigo, novo);
      setMsg({ ok: r.ok, t: r.mensagem });
    });
  }

  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <form action={enviar}>
          <input type="hidden" name="codigo" value={codigo} />
          <span className="inline-flex items-center gap-1">
            <select
              name="parte"
              defaultValue={parteSugerida}
              aria-label="Este comprovante é do"
              className="rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-xs text-slate-600"
            >
              <option value="sinal">Sinal</option>
              <option value="restante">Restante</option>
              <option value="total">Valor total</option>
            </select>
            <label
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 ${enviando ? "bg-slate-50 text-slate-400 ring-slate-200" : "bg-white text-primaria ring-primaria/30 hover:bg-primaria/5"}`}
            >
              <Paperclip className="size-3.5" aria-hidden />
              {enviando ? "Guardando…" : "Anexar comprovante"}
              <input
                type="file"
                name="arquivo"
                accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
                className="sr-only"
                disabled={enviando}
                onChange={(e) => e.currentTarget.form?.requestSubmit()}
              />
            </label>
          </span>
        </form>
        {podeMudar && pendente ? (
          <>
            <button
              type="button"
              disabled={salvando}
              onClick={() => marcar("Sinal pago")}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100 disabled:opacity-60"
            >
              <CircleCheck className="size-3.5" aria-hidden /> Sinal pago
            </button>
            <button
              type="button"
              disabled={salvando}
              onClick={() => marcar("Pago")}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <CircleCheck className="size-3.5" aria-hidden /> Pago
            </button>
          </>
        ) : podeMudar && status === "Sinal pago" ? (
          <button
            type="button"
            disabled={salvando}
            onClick={() => marcar("Pago")}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <CircleCheck className="size-3.5" aria-hidden /> Quitou: Pago
          </button>
        ) : null}
      </div>
      {salvando ? (
        <p className="text-[11px] text-slate-400">Salvando…</p>
      ) : null}
      {estado ? (
        <p
          role="status"
          className={`text-[11px] ${estado.ok ? "text-emerald-700" : "text-red-700"}`}
        >
          {estado.mensagem}
        </p>
      ) : null}
      {msg ? (
        <p
          role="status"
          className={`text-[11px] ${msg.ok ? "text-emerald-700" : "text-red-700"}`}
        >
          {msg.t}
        </p>
      ) : null}
    </div>
  );
}
