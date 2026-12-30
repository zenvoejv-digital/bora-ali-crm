"use client";

import { useState } from "react";
import { BadgeCheck, X } from "lucide-react";
import { chavePax, type Onibus } from "@/lib/onibus";
import type { LinhaLista } from "./lista";

type Props = {
  passageiros: LinhaLista[];
  dois: boolean;
  gestao: boolean;
  onde: Map<string, Onibus | null>;
  ocupado: boolean;
  marcar: (l: LinhaLista, monitor: boolean) => void;
  mudar: (l: LinhaLista, o: Onibus) => void;
};

/** Monitores da viagem: o gestor marca quem é e, com 2 ônibus, escolhe o de cada um. Cada monitor muda sozinho, mesmo sendo da mesma reserva. */
export function Monitores({ passageiros, dois, gestao, onde, ocupado, marcar, mudar }: Props) {
  const [escolha, setEscolha] = useState("");
  const monitores = passageiros.filter((p) => p.monitor);
  if (!gestao && !monitores.length) return null;
  const semMonitor = dois && monitores.length ? ([1, 2] as const).filter((o) => !monitores.some((m) => onde.get(chavePax(m)) === o)) : [];
  const outros = passageiros.filter((p) => !p.monitor && !p.colo).sort((a, b) => a.nome.localeCompare(b.nome));

  return (
    <section className="cartao mb-4 p-4 print:hidden" aria-label="Monitores">
      <h2 className="flex items-center gap-1 text-sm font-semibold text-slate-900"><BadgeCheck className="size-4" aria-hidden /> Monitores da viagem</h2>
      {monitores.length ? (
        <ul className="mt-2 divide-y divide-slate-100">
          {monitores.map((m) => {
            const atual = onde.get(chavePax(m));
            return (
              <li key={chavePax(m)} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0 break-words text-sm font-medium text-slate-900">{m.nome}<span className="block text-[11px] font-normal text-slate-500">{m.assento ? `assento ${m.assento}` : "sem assento marcado"}</span></span>
                <span className="flex items-center gap-1">
                  {dois ? (
                    <span className="flex gap-1" role="group" aria-label={`Ônibus do monitor ${m.nome}`}>
                      {([1, 2] as const).map((o) => (
                        <button key={o} type="button" disabled={ocupado || !gestao || atual === o} aria-pressed={atual === o} onClick={() => mudar(m, o)} className={`min-h-10 rounded-lg px-3 text-xs font-bold ${atual === o ? "bg-primaria text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200 disabled:opacity-60"}`}>
                          Ônibus {o}
                        </button>
                      ))}
                    </span>
                  ) : null}
                  {gestao ? <button type="button" disabled={ocupado} onClick={() => marcar(m, false)} title="Não é monitor" aria-label={`Tirar ${m.nome} dos monitores`} className="rounded p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><X className="size-4" aria-hidden /></button> : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : <p className="mt-1 text-xs text-slate-500">Nenhum monitor marcado. Escolha entre os passageiros da lista.</p>}
      {semMonitor.length ? <p role="status" className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">O ônibus {semMonitor.join(" e o ")} está sem monitor.</p> : null}
      {gestao ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <select aria-label="Escolher monitor" className="campo min-w-0 flex-1 basis-52 py-2" value={escolha} onChange={(e) => setEscolha(e.target.value)}>
            <option value="">Escolha quem é monitor</option>
            {outros.map((p) => <option key={chavePax(p)} value={chavePax(p)}>{p.nome}</option>)}
          </select>
          <button type="button" className="botao-secundario" disabled={!escolha || ocupado} onClick={() => { const p = outros.find((x) => chavePax(x) === escolha); if (p) marcar(p, true); setEscolha(""); }}>Marcar como monitor</button>
        </div>
      ) : null}
    </section>
  );
}
