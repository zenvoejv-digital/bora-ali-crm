"use client";

import { ArrowLeftRight } from "lucide-react";
import { ocupaBanco } from "@/lib/embarque";
import { chavePax, type Onibus } from "@/lib/onibus";
import type { LinhaLista } from "./lista";

type Props = {
  passageiros: LinhaLista[];
  onde: Map<string, Onibus | null>;
  ocupado: boolean;
  /** leva exatamente estes passageiros */
  mover: (quem: LinhaLista[], o: Onibus) => void;
  /** contratante leva a reserva inteira; acompanhante muda sozinho */
  mudar: (l: LinhaLista, o: Onibus) => void;
};
const SEM = "Sem ponto de embarque";

/** Quem vai em cada ônibus, por ponto de embarque: muda o ponto inteiro, uma reserva ou uma pessoa. Não sai na impressão. */
export function EditarOnibus({ passageiros, onde, ocupado, mover, mudar }: Props) {
  const pontos = new Map<string, LinhaLista[]>();
  for (const p of passageiros) {
    const k = p.embarqueGrupo || SEM;
    pontos.set(k, [...(pontos.get(k) ?? []), p]);
  }
  const conta = (l: LinhaLista[], o: Onibus | null) => l.filter((p) => ocupaBanco(p) && (onde.get(chavePax(p)) ?? null) === o).length;

  return (
    <details className="cartao p-4">
      <summary className="cursor-pointer text-sm font-semibold text-slate-900"><ArrowLeftRight className="mr-1 inline size-4" aria-hidden /> Editar quem vai em cada ônibus</summary>
      <p className="mt-2 text-xs text-slate-600">Mude o ponto de embarque inteiro ou abra o ponto para mudar pessoas. O contratante leva a reserva inteira; o acompanhante muda sozinho. Salva na hora.</p>
      <ul className="mt-3 space-y-2">
        {[...pontos].map(([ponto, l]) => {
          const [um, dois, sem] = [conta(l, 1), conta(l, 2), conta(l, null)];
          return (
            <li key={ponto} className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{ponto}</p>
                  <p className="text-xs text-slate-600">Ônibus 1: <b>{um}</b> · Ônibus 2: <b>{dois}</b>{sem ? <> · sem ônibus: <b>{sem}</b></> : null}</p>
                </div>
                <div className="flex gap-2">
                  {([1, 2] as const).map((o) => (
                    <button key={o} type="button" disabled={ocupado || l.every((p) => onde.get(chavePax(p)) === o)} onClick={() => mover(l, o)} className="min-h-10 rounded-lg bg-slate-100 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-50">
                      Todos no {o}
                    </button>
                  ))}
                </div>
              </div>
              <details className="mt-2">
                <summary className="cursor-pointer text-xs font-semibold text-primaria">Ver passageiros</summary>
                <ul className="mt-1 divide-y divide-slate-100">
                  {l.map((p) => {
                    const atual = onde.get(chavePax(p));
                    const leva = p.contratante && passageiros.some((x) => x !== p && x.codigo === p.codigo);
                    return (
                      <li key={chavePax(p)} className="flex items-center justify-between gap-3 py-1.5">
                        <span className={`min-w-0 break-words text-sm ${p.contratante ? "font-medium text-slate-900" : "pl-4 text-slate-700"}`}>
                          {p.nome}{p.monitor ? <b className="ml-1 rounded border border-violet-700 px-1 text-[10px] text-violet-800">MONITOR</b> : null}
                          {leva ? <span className="block text-[11px] font-normal text-slate-500">leva a reserva inteira</span> : null}
                          {p.embarque && p.embarque !== p.embarqueGrupo ? <span className="block text-[11px] font-normal text-orange-700">embarca em {p.embarque}</span> : null}
                          {ocupaBanco(p) ? null : <span className="block text-[11px] font-normal text-sky-800">criança de colo</span>}
                        </span>
                        <span className="flex shrink-0 gap-1" role="group" aria-label={`Ônibus de ${p.nome}`}>
                          {([1, 2] as const).map((o) => (
                            <button key={o} type="button" disabled={ocupado} aria-pressed={atual === o} aria-label={`Ônibus ${o}`} onClick={() => mudar(p, o)} className={`size-10 rounded-lg text-sm font-bold ${atual === o ? "bg-primaria text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"} disabled:opacity-60`}>
                              {o}
                            </button>
                          ))}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
