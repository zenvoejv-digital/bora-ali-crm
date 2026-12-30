"use client";

import { useState } from "react";
import { Armchair } from "lucide-react";
import { ocupaBanco, type resumoBancos } from "@/lib/embarque";
import type { LinhaLista } from "./lista";

type Props = {
  bancos: number | null;
  passageiros: LinhaLista[];
  resumo: ReturnType<typeof resumoBancos>;
  sentar: (l: LinhaLista, banco: string) => void;
  liberar: (l: LinhaLista) => void;
  /** com 2 ônibus: "Ônibus 1" */
  titulo?: string;
};
const chave = (l: LinhaLista) => `${l.codigo}-${l.ordem}`;
const curto = (nome: string) => nome.trim().split(/\s+/)[0] ?? "";

/** Mapa dos bancos do ônibus: toque num banco e escolha quem senta ali. Não sai na impressão. */
export function MapaBancos({ bancos, passageiros, resumo, sentar, liberar, titulo }: Props) {
  const [banco, setBanco] = useState("");
  const noBanco = new Map<string, LinhaLista[]>();
  for (const p of passageiros) if (p.assento && ocupaBanco(p)) noBanco.set(p.assento, [...(noBanco.get(p.assento) ?? []), p]);
  const ocupantes = noBanco.get(banco) ?? [];
  const semBanco = passageiros.filter((p) => ocupaBanco(p) && !p.assento);
  const sentados = passageiros.filter((p) => p.assento && ocupaBanco(p) && p.assento !== banco);
  const colo = passageiros.filter((p) => !ocupaBanco(p));

  const contas = [
    `${resumo.precisa} precisa${resumo.precisa === 1 ? "" : "m"} de banco`,
    resumo.colo ? `${resumo.colo} de colo (não conta${resumo.colo === 1 ? "" : "m"})` : "",
    resumo.semAssento ? `${resumo.semAssento} sem assento marcado` : "",
  ].filter(Boolean).join(" · ");

  return (
    <details className="cartao mb-4 p-4 print:hidden" open>
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">
        <Armchair className="mr-1 inline size-4" aria-hidden /> {titulo ? `${titulo} · bancos` : "Bancos"}: <span className="font-normal text-slate-600">{contas}</span>
        {resumo.sobra != null ? (
          <span className={`selo ml-2 ${resumo.sobra < 0 ? "bg-red-100 text-red-800" : resumo.sobra === 0 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
            {resumo.sobra < 0 ? `faltam ${-resumo.sobra}` : resumo.sobra === 0 ? "ônibus completo" : `sobra${resumo.sobra === 1 ? "" : "m"} ${resumo.sobra}`}
          </span>
        ) : null}
      </summary>
      {bancos == null ? (
        <p className="mt-2 text-xs text-slate-500">Esta viagem está sem número de vagas. Preencha as vagas na viagem para ver o mapa e os bancos que sobram; o assento de cada um pode ser digitado na lista abaixo.</p>
      ) : (
        <div className="mt-3 grid gap-4 md:grid-cols-[auto_minmax(0,1fr)]">
          <div>
            <div className="grid grid-cols-[repeat(2,4rem)_1rem_repeat(2,4rem)] gap-1" role="group" aria-label={titulo ? `Mapa dos bancos do ${titulo}` : "Mapa dos bancos"}>
              {Array.from({ length: bancos }, (_, i) => {
                const b = String(i + 1);
                const quem = noBanco.get(b) ?? [];
                const cor = quem.length > 1 ? "border-red-400 bg-red-50 text-red-800" : quem.length ? "border-sky-300 bg-sky-50 text-sky-900" : "border-dashed border-slate-300 bg-white text-slate-400 hover:bg-slate-50";
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBanco(b === banco ? "" : b)}
                    aria-pressed={b === banco}
                    title={quem.length ? quem.map((q) => q.nome).join(", ") : "Vazio"}
                    className={`h-10 truncate rounded-lg border px-1 text-[10px] leading-tight ${i % 4 === 2 ? "col-start-4" : ""} ${cor} ${b === banco ? "ring-2 ring-primaria" : ""}`}
                  >
                    <b className="block text-xs">{b}</b>
                    {quem.length > 1 ? "repetido" : quem.length ? curto(quem[0].nome) : "vazio"}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-slate-500">{titulo ? `${titulo}: ${bancos} lugares.` : `Usa o número de vagas da viagem (${bancos}).`} A posição no ônibus real pode mudar.</p>
          </div>
          <div className="space-y-3 text-sm">
            {banco ? (
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="font-semibold text-slate-900">Banco {banco}: <span className="font-normal">{ocupantes.map((o) => o.nome).join(", ") || "vazio"}</span></p>
                <label className="mt-2 block text-xs text-slate-600">
                  Quem senta aqui
                  <select
                    className="campo mt-1"
                    value=""
                    onChange={(e) => {
                      const l = passageiros.find((p) => chave(p) === e.target.value);
                      if (l) { sentar(l, banco); setBanco(""); }
                    }}
                  >
                    <option value="">Escolha o passageiro</option>
                    {semBanco.length ? <optgroup label="Sem assento">{semBanco.map((p) => <option key={chave(p)} value={chave(p)}>{p.nome}</option>)}</optgroup> : null}
                    {sentados.length ? <optgroup label={ocupantes.length ? "Trocar de lugar com" : "Mudar para cá"}>{sentados.map((p) => <option key={chave(p)} value={chave(p)}>{p.nome} (banco {p.assento})</option>)}</optgroup> : null}
                  </select>
                </label>
                {ocupantes.map((o) => (
                  <button key={chave(o)} type="button" onClick={() => liberar(o)} className="mr-2 mt-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    Tirar {curto(o.nome)} do banco
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">Toque num banco para escolher quem senta ali. Também dá para digitar o número na coluna Assento.</p>
            )}
            {semBanco.length ? <p className="text-xs text-slate-600"><b>Sem assento:</b> {semBanco.map((p) => p.nome).join(", ")}</p> : null}
            {colo.length ? <p className="text-xs text-slate-600"><b>De colo:</b> {colo.map((p) => p.nome).join(", ")}</p> : null}
          </div>
        </div>
      )}
    </details>
  );
}
