"use client";

import { useMemo, useState, useTransition, type DragEvent } from "react";
import clsx from "clsx";
import { CircleAlert, MapPin, MessageCircle, Users } from "lucide-react";
import { moverNegociacao } from "./actions";
import { formatarMoeda, tempoRelativo } from "@/lib/formato";
import { linkWhatsApp, mensagemLead } from "@/lib/whatsapp";

export type EtapaKanban = { id: number; nome: string; cor: string; tipo: string };
export type CartaoKanban = {
  id: number;
  titulo: string;
  etapaId: number;
  origem: string;
  origemNome: string;
  destino: string | null;
  numPessoas: number | null;
  valor: number | null;
  criadoEm: string;
  clienteNome: string;
  telefone: string | null;
  responsavel: string | null;
};

export function Kanban({ etapas, cartoes: iniciais }: { etapas: EtapaKanban[]; cartoes: CartaoKanban[] }) {
  const [cartoes, setCartoes] = useState(iniciais);
  const [arrastando, setArrastando] = useState<number | null>(null);
  const [alvo, setAlvo] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [, iniciar] = useTransition();

  const porEtapa = useMemo(() => {
    const m = new Map<number, CartaoKanban[]>();
    etapas.forEach((e) => m.set(e.id, []));
    cartoes.forEach((c) => m.get(c.etapaId)?.push(c));
    return m;
  }, [cartoes, etapas]);

  function mover(cartaoId: number, etapaId: number) {
    const atual = cartoes.find((c) => c.id === cartaoId);
    if (!atual || atual.etapaId === etapaId) return;
    const anterior = cartoes;
    setErro(null);
    setCartoes((cs) => cs.map((c) => (c.id === cartaoId ? { ...c, etapaId } : c)));
    iniciar(async () => {
      const r = await moverNegociacao({ negociacaoId: cartaoId, etapaId });
      if (!r.ok) {
        setCartoes(anterior);
        setErro(r.erro);
      }
    });
  }

  function aoSoltar(e: DragEvent, etapaId: number) {
    e.preventDefault();
    const id = Number(e.dataTransfer.getData("text/plain"));
    setAlvo(null);
    setArrastando(null);
    if (id) mover(id, etapaId);
  }

  return (
    <div>
      {erro ? (
        <div role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" aria-hidden /> {erro}
        </div>
      ) : null}

      <div className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
        {etapas.map((etapa) => {
          const itens = porEtapa.get(etapa.id) ?? [];
          const total = itens.reduce((s, c) => s + (c.valor ?? 0), 0);
          return (
            <section
              key={etapa.id}
              aria-label={etapa.nome}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (alvo !== etapa.id) setAlvo(etapa.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setAlvo(null);
              }}
              onDrop={(e) => aoSoltar(e, etapa.id)}
              className={clsx(
                "flex w-72 shrink-0 flex-col rounded-2xl border bg-slate-100/70 transition",
                alvo === etapa.id ? "border-primaria/50 bg-primaria/5 ring-2 ring-primaria/20" : "border-slate-200/80",
              )}
            >
              <header className="flex items-center justify-between gap-2 px-3.5 pb-2 pt-3.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: etapa.cor }} aria-hidden />
                  <h2 className="truncate text-sm font-semibold text-slate-800">{etapa.nome}</h2>
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-500 ring-1 ring-slate-200">
                    {itens.length}
                  </span>
                </div>
                {total > 0 ? <span className="text-xs font-medium text-slate-500">{formatarMoeda(total)}</span> : null}
              </header>

              <ul className="flex min-h-24 flex-1 flex-col gap-2.5 px-2.5 pb-3">
                {itens.map((c) => {
                  const wa = linkWhatsApp(c.telefone, mensagemLead({ nome: c.clienteNome, destino: c.destino, origem: c.origem }));
                  return (
                    <li
                      key={c.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", String(c.id));
                        e.dataTransfer.effectAllowed = "move";
                        setArrastando(c.id);
                      }}
                      onDragEnd={() => {
                        setArrastando(null);
                        setAlvo(null);
                      }}
                      className={clsx(
                        "cartao cursor-grab p-3 transition active:cursor-grabbing",
                        arrastando === c.id && "opacity-50",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold leading-snug text-slate-900">{c.clienteNome}</p>
                        <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                          {c.origemNome}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{c.titulo}</p>

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        {c.destino ? (
                          <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden />{c.destino}</span>
                        ) : null}
                        {c.numPessoas ? (
                          <span className="inline-flex items-center gap-1"><Users className="size-3.5" aria-hidden />{c.numPessoas}</span>
                        ) : null}
                        {c.valor ? <span className="font-semibold text-slate-700">{formatarMoeda(c.valor)}</span> : null}
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                        <span className="truncate text-[11px] text-slate-400">
                          {tempoRelativo(c.criadoEm)}
                          {c.responsavel ? ` · ${c.responsavel.split(" ")[0]}` : ""}
                        </span>
                        <div className="flex items-center gap-1">
                          {wa ? (
                            <a
                              href={wa}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-lg p-1.5 text-emerald-600 transition hover:bg-emerald-50"
                              aria-label={`Chamar ${c.clienteNome} no WhatsApp`}
                              title="Chamar no WhatsApp"
                            >
                              <MessageCircle className="size-4" />
                            </a>
                          ) : null}
                          {/* Alternativa ao arrastar (celular/teclado) */}
                          <select
                            aria-label={`Mover ${c.clienteNome} para outra etapa`}
                            value={c.etapaId}
                            onChange={(e) => mover(c.id, Number(e.target.value))}
                            className="max-w-24 rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-600 outline-none focus:border-primaria"
                          >
                            {etapas.map((et) => (
                              <option key={et.id} value={et.id}>{et.nome}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </li>
                  );
                })}
                {itens.length === 0 ? (
                  <li className="grid flex-1 place-items-center rounded-xl border-2 border-dashed border-slate-200 py-6 text-xs text-slate-400">
                    Arraste para cá
                  </li>
                ) : null}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
