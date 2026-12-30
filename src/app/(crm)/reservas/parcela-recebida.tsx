"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { marcarParcela } from "./pagamentos-actions";

/** Um toque marca a parcela como recebida; tocar de novo desfaz (pergunta antes). */
export function ParcelaRecebida({ codigo, pagamento, n, recebida }: { codigo: string; pagamento: string; n: number; recebida: boolean }) {
  const [erro, setErro] = useState("");
  const [salvando, iniciar] = useTransition();
  function tocar() {
    if (recebida && !window.confirm(`Desmarcar a parcela ${n}? Ela volta para "a receber".`)) return;
    setErro("");
    iniciar(async () => {
      const r = await marcarParcela(codigo, pagamento, n, !recebida).catch(() => ({ ok: false, mensagem: "Sem conexão. Tente de novo." }));
      if (!r.ok) setErro(r.mensagem);
    });
  }
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button" onClick={tocar} disabled={salvando} aria-pressed={recebida}
        className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-3 text-xs font-semibold disabled:opacity-60 ${recebida ? "bg-emerald-100 text-emerald-800" : "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-emerald-50"}`}
      >
        <Check className="size-3.5" aria-hidden /> {salvando ? "Salvando…" : recebida ? "Recebida" : "Recebi"}
      </button>
      {erro ? <span role="alert" className="text-[11px] font-semibold text-red-700">{erro}</span> : null}
    </span>
  );
}
