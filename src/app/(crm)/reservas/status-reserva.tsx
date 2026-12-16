"use client";

import { useState, useTransition } from "react";
import { STATUS_RESERVA } from "@/lib/reserva-site";
import { mudarStatusReserva } from "./actions";

/** Troca o status da reserva direto no CRM (admin e gestor). */
export function StatusReservaSelect({ codigo, status, cor }: { codigo: string; status: string; cor: string }) {
  const [atual, setAtual] = useState(status);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [salvando, iniciar] = useTransition();
  // status mudou fora daqui (planilha, prazo vencido sozinho): acompanha
  const [ultimo, setUltimo] = useState(status);
  if (status !== ultimo && !salvando) {
    setUltimo(status);
    setAtual(status);
  }
  return (
    <div className="min-w-36">
      <select
        aria-label={`Status da reserva ${codigo}`}
        value={atual}
        disabled={salvando}
        onChange={(e) => {
          const novo = e.target.value;
          const antes = atual;
          if (novo === "Cancelada" && !window.confirm(`Cancelar a reserva ${codigo}? A vaga volta para o site.`)) return;
          setAtual(novo);
          setMsg(null);
          iniciar(async () => {
            const r = await mudarStatusReserva(codigo, novo);
            if (!r.ok) setAtual(antes);
            setMsg({ ok: r.ok, t: r.mensagem });
          });
        }}
        className={`selo ${cor} cursor-pointer border-0 pr-6 disabled:opacity-60`}
      >
        {STATUS_RESERVA.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      {salvando ? <p className="mt-1 text-[11px] text-slate-400">Salvando…</p> : msg ? <p className={`mt-1 text-[11px] ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.t}</p> : null}
    </div>
  );
}
