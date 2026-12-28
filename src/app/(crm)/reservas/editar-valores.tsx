"use client";

import { useState, useTransition } from "react";
import { CircleDollarSign, Save, X } from "lucide-react";
import { brl } from "@/lib/contrato";
import { lerValorDigitado } from "@/lib/valores-reserva";
import { editarValoresReserva } from "./actions";

type Passageiro = { ordem: number; nome: string; valor: number };
const paraCampo = (v: number) => v.toFixed(2).replace(".", ",");

/** Corrigir o valor de cada passageiro numa reserva já feita (loja ou site), vendo o total antes de salvar. */
export function EditarValores({ codigo, passageiros }: { codigo: string; passageiros: Passageiro[] }) {
  const [aberto, setAberto] = useState(false);
  const [v, setV] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [salvando, iniciar] = useTransition();

  if (!aberto) {
    return (
      <div className="my-2">
        <button
          type="button"
          onClick={() => { setV(Object.fromEntries(passageiros.map((p) => [p.ordem, paraCampo(p.valor)]))); setMsg(null); setAberto(true); }}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <CircleDollarSign className="size-3.5" aria-hidden /> Editar valores
        </button>
        {msg ? <p role="status" className="mt-1 text-xs text-emerald-700">{msg.t}</p> : null}
      </div>
    );
  }

  const lidos = passageiros.map((p) => lerValorDigitado(v[p.ordem] ?? ""));
  const invalido = lidos.some((x) => x === null);
  const total = lidos.reduce<number>((s, x) => s + (x ?? 0), 0);
  return (
    <form
      className="my-2 rounded-lg bg-white p-3 ring-1 ring-slate-200"
      onSubmit={(e) => {
        e.preventDefault();
        const mudou = Object.fromEntries(passageiros.filter((p, i) => lidos[i] !== p.valor).map((p) => [String(p.ordem), v[p.ordem] ?? ""]));
        if (!Object.keys(mudou).length) { setAberto(false); return; }
        iniciar(async () => {
          const r = await editarValoresReserva(codigo, mudou);
          setMsg({ ok: r.ok, t: r.mensagem });
          if (r.ok) setAberto(false);
        });
      }}
    >
      <div className="space-y-2">
        {passageiros.map((p, i) => (
          <label key={p.ordem} className="flex items-center justify-between gap-3 text-xs">
            <span className="min-w-0 truncate font-medium text-slate-700">{p.nome || `Passageiro ${p.ordem}`}</span>
            <span className="flex shrink-0 items-center gap-1.5 text-slate-500">
              R$
              <input
                className="campo w-28 py-1.5 text-right"
                inputMode="decimal"
                value={v[p.ordem] ?? ""}
                aria-invalid={lidos[i] === null}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setV((o) => ({ ...o, [p.ordem]: e.target.value }))}
              />
            </span>
          </label>
        ))}
      </div>
      <p className="mt-2 flex justify-between border-t border-slate-100 pt-2 text-sm font-semibold text-slate-900"><span>Total da reserva</span><span>{invalido ? "—" : brl(total)}</span></p>
      <p className="mt-1 text-[11px] text-slate-500">O sinal que já foi pago não muda: a diferença vai para o restante. Sem pagamento, o sinal volta a ser 50%.</p>
      {invalido ? <p className="mt-1 text-xs text-red-700">Confira os valores (ex.: 230,00).</p> : null}
      {msg && !msg.ok ? <p role="alert" className="mt-1 text-xs font-semibold text-red-700">{msg.t}</p> : null}
      <div className="mt-2 flex gap-2">
        <button type="submit" disabled={salvando || invalido} className="inline-flex items-center gap-1 rounded-lg bg-primaria px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"><Save className="size-3.5" aria-hidden /> {salvando ? "Salvando…" : "Salvar valores"}</button>
        <button type="button" onClick={() => setAberto(false)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"><X className="size-3.5" aria-hidden /> Cancelar</button>
      </div>
    </form>
  );
}
