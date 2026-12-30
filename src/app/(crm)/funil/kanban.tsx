"use client";

import { useMemo, useState, useSyncExternalStore, useTransition, type DragEvent } from "react";
import Link from "@/components/link";
import clsx from "clsx";
import { ChevronLeft, ChevronRight, CircleAlert, Eye, EyeOff, MapPin, MessageCircle, MoreHorizontal, RotateCcw, Search, Users } from "lucide-react";
import { moverNegociacao } from "./actions";
import { formatarMoeda, tempoRelativo } from "@/lib/formato";
import { linkWhatsApp, mensagemLead } from "@/lib/whatsapp";
import { bateBusca } from "@/lib/busca";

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
  clienteId: number | null;
  clienteNome: string;
  telefone: string | null;
  responsavel: string | null;
  /** a reserva deste cartão foi excluída: a pessoa não tem vaga */
  semReserva: boolean;
};

/**
 * Quantos cartões mostrar por etapa antes do "ver mais" (a busca procura em todos).
 * Desenhar centenas de cartões de uma vez no servidor estourava o limite da Cloudflare (erro 1102).
 */
const LIMITE = 20;

/** Só monta a versão da tela em uso (computador ou celular); antes as duas eram desenhadas sempre. */
const TELA_GRANDE = "(min-width: 64rem)";
function assinarTela(f: () => void) {
  const m = window.matchMedia(TELA_GRANDE);
  m.addEventListener("change", f);
  return () => m.removeEventListener("change", f);
}

export function Kanban({ etapas, cartoes: iniciais }: { etapas: EtapaKanban[]; cartoes: CartaoKanban[] }) {
  const [cartoes, setCartoes] = useState(iniciais);
  const [arrastando, setArrastando] = useState<number | null>(null);
  const [alvo, setAlvo] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [verEncerradas, setVerEncerradas] = useState(false);
  const [abertaNoCelular, setAbertaNoCelular] = useState<number>(etapas.find((e) => e.tipo === "aberta")?.id ?? etapas[0]?.id);
  const [limites, setLimites] = useState<Record<number, number>>({});
  const telaGrande = useSyncExternalStore(assinarTela, () => window.matchMedia(TELA_GRANDE).matches, () => true);
  const [, iniciar] = useTransition();

  // caminho das setas: etapas abertas e depois "ganho" (Perdido só pelo menu)
  const caminho = useMemo(() => etapas.filter((e) => e.tipo !== "perdido"), [etapas]);
  const encerrada = (e: EtapaKanban) => e.tipo !== "aberta";

  const filtrados = useMemo(() => {
    if (!busca.trim()) return cartoes;
    return cartoes.filter((c) =>
      bateBusca(busca, { outros: [[c.clienteNome, c.destino, c.titulo, c.responsavel].join(" ")], telefones: [c.telefone], codigos: [/BA-[A-Z0-9]+/.exec(c.titulo)?.[0]] }),
    );
  }, [cartoes, busca]);

  const porEtapa = useMemo(() => {
    const m = new Map<number, CartaoKanban[]>();
    etapas.forEach((e) => m.set(e.id, []));
    filtrados.forEach((c) => m.get(c.etapaId)?.push(c));
    return m;
  }, [filtrados, etapas]);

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

  function vizinha(etapaId: number, passo: -1 | 1): EtapaKanban | null {
    const i = caminho.findIndex((e) => e.id === etapaId);
    if (i < 0) return passo === -1 ? caminho[caminho.length - 2] ?? null : null; // de Perdido, volta para a última aberta
    return caminho[i + passo] ?? null;
  }

  function alvoDeSoltar(etapaId: number) {
    return {
      onDragOver: (e: DragEvent) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (alvo !== etapaId) setAlvo(etapaId);
      },
      onDragLeave: (e: DragEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setAlvo(null);
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        const id = Number(e.dataTransfer.getData("text/plain"));
        setAlvo(null);
        setArrastando(null);
        if (id) mover(id, etapaId);
      },
    };
  }

  function cartao(c: CartaoKanban) {
    const wa = linkWhatsApp(c.telefone, mensagemLead({ nome: c.clienteNome, destino: c.destino, origem: c.origem }));
    const ant = vizinha(c.etapaId, -1);
    const prox = vizinha(c.etapaId, 1);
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
        className={clsx("cartao cursor-grab px-3 py-2.5 transition active:cursor-grabbing", arrastando === c.id && "opacity-50")}
      >
        <div className="flex items-start justify-between gap-2">
          {c.clienteId ? (
            <Link href={`/clientes/${c.clienteId}`} className="min-w-0 truncate text-sm font-semibold text-slate-900 hover:text-primaria hover:underline" title={c.titulo}>
              {c.clienteNome}
            </Link>
          ) : (
            <p className="min-w-0 truncate text-sm font-semibold text-slate-900" title={c.titulo}>{c.clienteNome}</p>
          )}
          {wa ? (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="-mr-1 -mt-0.5 shrink-0 rounded-lg p-1 text-emerald-600 transition hover:bg-emerald-50" aria-label={`Chamar ${c.clienteNome} no WhatsApp`} title="Chamar no WhatsApp">
              <MessageCircle className="size-4" />
            </a>
          ) : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500">
          {c.destino ? <span className="inline-flex min-w-0 items-center gap-1"><MapPin className="size-3 shrink-0" aria-hidden /><span className="truncate">{c.destino}</span></span> : null}
          {c.numPessoas ? <span className="inline-flex items-center gap-1"><Users className="size-3" aria-hidden />{c.numPessoas}</span> : null}
          {c.valor ? <span className="font-semibold text-slate-700">{formatarMoeda(c.valor)}</span> : null}
        </div>
        {c.semReserva ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            {etapas.find((e) => e.id === c.etapaId)?.tipo !== "perdido" ? <span className="selo bg-amber-100 text-amber-800">Sem vaga</span> : null}
            <Link href={`/reservas/nova?cartao=${c.id}`} title="A reserva foi excluída. Abre a nova reserva já preenchida com o cadastro do cliente." className="inline-flex items-center gap-1 rounded-lg bg-primaria px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90">
              <RotateCcw className="size-3.5" aria-hidden /> Refazer reserva
            </Link>
          </div>
        ) : null}
        <div className="mt-2 flex items-center justify-between gap-1">
          <span className="truncate text-[11px] text-slate-400">
            {tempoRelativo(c.criadoEm)} · {c.origemNome}
            {c.responsavel ? ` · ${c.responsavel.split(" ")[0]}` : ""}
          </span>
          <div className="flex shrink-0 items-center">
            <button type="button" disabled={!ant} onClick={() => ant && mover(c.id, ant.id)} title={ant ? `Voltar para ${ant.nome}` : undefined} aria-label={ant ? `Voltar ${c.clienteNome} para ${ant.nome}` : "Sem etapa anterior"} className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:invisible">
              <ChevronLeft className="size-4" />
            </button>
            <span className="relative grid size-6 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-within:ring-2 focus-within:ring-primaria/30" title="Mover para…">
              <MoreHorizontal className="size-4" aria-hidden />
              <select
                aria-label={`Mover ${c.clienteNome} para outra etapa`}
                value={c.etapaId}
                onChange={(e) => mover(c.id, Number(e.target.value))}
                className="absolute inset-0 cursor-pointer opacity-0"
              >
                {etapas.map((et) => <option key={et.id} value={et.id}>{et.nome}</option>)}
              </select>
            </span>
            <button type="button" disabled={!prox} onClick={() => prox && mover(c.id, prox.id)} title={prox ? `Avançar para ${prox.nome}` : undefined} aria-label={prox ? `Avançar ${c.clienteNome} para ${prox.nome}` : "Última etapa"} className="rounded-md p-1 text-primaria transition hover:bg-primaria/10 disabled:invisible">
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      </li>
    );
  }

  function coluna(etapa: EtapaKanban, celular = false) {
    const todos = porEtapa.get(etapa.id) ?? [];
    const total = todos.reduce((s, c) => s + (c.valor ?? 0), 0);
    const limite = limites[etapa.id] ?? LIMITE;
    const limitar = todos.length > limite;
    const itens = limitar ? todos.slice(0, limite) : todos;
    return (
      <section
        key={etapa.id}
        aria-label={etapa.nome}
        {...alvoDeSoltar(etapa.id)}
        className={clsx(
          "flex min-w-0 flex-col rounded-2xl border",
          !celular && "max-h-[calc(100dvh-15rem)] min-h-64",
          alvo === etapa.id ? "border-[color-mix(in_srgb,var(--cor-primaria)_50%,white)] bg-[color-mix(in_srgb,var(--cor-primaria)_5%,white)] ring-2 ring-primaria/20" : "border-[#e7ecf3] bg-[#f2f5fa]",
        )}
      >
        <header className="flex items-center justify-between gap-2 px-3 pb-2 pt-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: etapa.cor }} aria-hidden />
            <h2 className="truncate text-sm font-semibold text-slate-800">{etapa.nome}</h2>
            <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-500 ring-1 ring-slate-200">{todos.length}</span>
          </div>
          {total > 0 ? <span className="shrink-0 text-[11px] font-medium text-slate-500">{formatarMoeda(total)}</span> : null}
        </header>
        <ul className="flex flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2.5">
          {itens.map((c) => cartao(c))}
          {limitar ? (
            <li>
              <button type="button" onClick={() => setLimites((l) => ({ ...l, [etapa.id]: limite + 40 }))} className="w-full rounded-xl py-2 text-xs font-semibold text-primaria hover:bg-white">
                Ver mais ({todos.length - limite} restante{todos.length - limite === 1 ? "" : "s"})
              </button>
            </li>
          ) : null}
          {todos.length === 0 ? (
            <li className="grid flex-1 place-items-center rounded-xl py-6 outline-2 -outline-offset-2 outline-dashed outline-slate-200 text-xs text-slate-400">
              {busca ? "Nada encontrado" : "Arraste para cá"}
            </li>
          ) : null}
        </ul>
      </section>
    );
  }

  const abertas = etapas.filter((e) => !encerrada(e));
  const fechadas = etapas.filter(encerrada);
  // em Fechado, mas com a reserva excluída: parece vendido e a pessoa não está na viagem
  const fechadosSemVaga = cartoes.filter((c) => c.semReserva && etapas.find((e) => e.id === c.etapaId)?.tipo === "ganho");
  const visiveis = verEncerradas ? etapas : abertas;
  const etapaCelular = etapas.find((e) => e.id === abertaNoCelular) ?? etapas[0];

  return (
    <div>
      {erro ? (
        <div role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" aria-hidden /> {erro}
        </div>
      ) : null}

      {fechadosSemVaga.map((c) => (
        <div key={c.id} role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="min-w-0 flex-1 basis-56"><b>{c.clienteNome} está em Fechado, mas sem vaga{c.destino ? ` em ${c.destino}` : ""}.</b> A reserva foi excluída, e mudar o cartão não coloca a pessoa na viagem.</span>
          <Link href={`/reservas/nova?cartao=${c.id}`} className="botao-primario"><RotateCcw className="size-4" aria-hidden /> Refazer reserva</Link>
        </div>
      ))}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 sm:max-w-xs">
          <span className="sr-only">Buscar no funil</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente, telefone, código ou destino" className="campo py-2 pl-9" />
        </label>
        <button type="button" onClick={() => setVerEncerradas((v) => !v)} aria-pressed={verEncerradas} className="botao-secundario hidden py-2 lg:inline-flex">
          {verEncerradas ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          {verEncerradas ? "Esconder fechados e perdidos" : "Mostrar fechados e perdidos"}
        </button>
      </div>

      {/* Computador: todas as etapas cabem na tela, sem rolar para o lado */}
      {telaGrande ? <div className="hidden gap-3 lg:flex">
        <div className="grid flex-1 gap-3" style={{ gridTemplateColumns: `repeat(${visiveis.length}, minmax(0, 1fr))` }}>
          {visiveis.map((e) => coluna(e))}
        </div>
        {!verEncerradas ? (
          <aside className="flex w-36 shrink-0 flex-col gap-3" aria-label="Etapas encerradas">
            {fechadas.map((e) => {
              const n = porEtapa.get(e.id)?.length ?? 0;
              return (
                <button
                  key={e.id}
                  type="button"
                  {...alvoDeSoltar(e.id)}
                  onClick={() => setVerEncerradas(true)}
                  title={`Solte um cartão aqui para mover para ${e.nome}. Clique para ver os cartões.`}
                  className={clsx(
                    "flex flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-2 py-6 text-center outline-2 -outline-offset-2 outline-dashed",
                    alvo === e.id ? "bg-[color-mix(in_srgb,var(--cor-primaria)_5%,white)] outline-primaria" : "bg-[#fbfcfd] outline-slate-200 hover:bg-white",
                  )}
                >
                  <span className="size-2.5 rounded-full" style={{ background: e.cor }} aria-hidden />
                  <span className="text-sm font-semibold text-slate-700">{e.nome}</span>
                  <span className="text-2xl font-bold text-slate-900">{n}</span>
                  <span className="text-[11px] text-slate-400">solte aqui</span>
                </button>
              );
            })}
          </aside>
        ) : null}
      </div> : null}

      {/* Celular e tablet: uma etapa por vez, escolhida nas abas */}
      {telaGrande ? null : <div className="lg:hidden">
        <nav aria-label="Etapas do funil" className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {etapas.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => setAbertaNoCelular(e.id)}
              aria-current={etapaCelular?.id === e.id ? "true" : undefined}
              className={clsx(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition",
                etapaCelular?.id === e.id ? "bg-primaria text-white" : "bg-white text-slate-600 ring-1 ring-slate-200",
              )}
            >
              {e.nome}
              <span className={clsx("text-xs", etapaCelular?.id === e.id ? "text-white/80" : "text-slate-400")}>{porEtapa.get(e.id)?.length ?? 0}</span>
            </button>
          ))}
        </nav>
        {etapaCelular ? coluna(etapaCelular, true) : null}
        <p className="mt-2 text-xs text-slate-400">Use as setas do cartão para avançar ou voltar de etapa.</p>
      </div>}
    </div>
  );
}
