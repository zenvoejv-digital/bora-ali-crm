"use client";

import { useState, useTransition } from "react";
import { Pencil, Save, X } from "lucide-react";
import { editarPassageiroReserva } from "../actions";

const CAMPOS_CONTRATANTE = ["Nome", "Telefone", "E-mail", "CPF", "RG", "Nascimento", "Endereço", "Emergência (nome)", "Emergência (tel.)", "Embarque"];
const CAMPOS_ACOMP = ["Nome", "CPF", "RG", "Nascimento", "Embarque"];
const ROTULO: Record<string, string> = { Telefone: "WhatsApp", Nascimento: "Nascimento (dd/mm/aaaa)", "Emergência (nome)": "Contato de emergência", "Emergência (tel.)": "Telefone de emergência" };

/** Corrigir os dados de um passageiro direto na reserva (atualiza WhatsApp, contrato e a ficha do cliente). */
export function EditarPassageiro({ codigo, ordem, contratante, dados }: { codigo: string; ordem: number; contratante: boolean; dados: Record<string, string> }) {
  const campos = contratante ? CAMPOS_CONTRATANTE : CAMPOS_ACOMP;
  const [aberto, setAberto] = useState(false);
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(campos.map((k) => [k, dados[k] ?? ""])));
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [salvando, iniciar] = useTransition();

  if (!aberto) {
    return (
      <button type="button" onClick={() => { setAberto(true); setMsg(null); }} className="mt-2 inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
        <Pencil className="size-3.5" aria-hidden /> Editar dados
      </button>
    );
  }
  return (
    <form
      className="mt-2 rounded-lg bg-white p-3 ring-1 ring-slate-200"
      onSubmit={(e) => {
        e.preventDefault();
        const mudou = Object.fromEntries(campos.filter((k) => (v[k] ?? "") !== (dados[k] ?? "")).map((k) => [k, v[k] ?? ""]));
        if (!Object.keys(mudou).length) { setAberto(false); return; }
        iniciar(async () => {
          const r = await editarPassageiroReserva(codigo, ordem, mudou);
          setMsg({ ok: r.ok, t: r.mensagem });
          if (r.ok) setAberto(false);
        });
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        {campos.map((k) => (
          <label key={k} className={`block text-xs ${k === "Endereço" ? "sm:col-span-2" : ""}`}>
            <span className="mb-0.5 block font-medium text-slate-600">{ROTULO[k] ?? k}</span>
            <input className="campo py-1.5" value={v[k] ?? ""} onChange={(e) => setV((o) => ({ ...o, [k]: e.target.value }))} />
          </label>
        ))}
      </div>
      {contratante ? <p className="mt-2 text-[11px] text-slate-500">O WhatsApp novo vale para o contratante e os acompanhantes desta reserva. Contrato já assinado continua como foi assinado.</p> : null}
      {msg && !msg.ok ? <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{msg.t}</p> : null}
      <div className="mt-2 flex gap-2">
        <button type="submit" disabled={salvando} className="inline-flex items-center gap-1 rounded-lg bg-primaria px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"><Save className="size-3.5" aria-hidden /> {salvando ? "Salvando…" : "Salvar"}</button>
        <button type="button" onClick={() => setAberto(false)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"><X className="size-3.5" aria-hidden /> Cancelar</button>
      </div>
    </form>
  );
}
