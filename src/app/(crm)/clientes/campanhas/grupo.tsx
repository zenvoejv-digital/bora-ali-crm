"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { Check, ChevronDown, Copy, MapPin, MessageCircle, Pencil, Send, Users } from "lucide-react";
import { aplicarModelo, FAIXAS, modeloPadrao, NOME_CATEGORIA, VARIAVEIS, type Faixa, type ViagemAgenda } from "@/lib/recomendacao";
import { linkWhatsApp } from "@/lib/whatsapp";
import { registrarEnvioWhatsApp } from "../actions";
import { formatoNumero } from "@/lib/intl";

export type ClienteCampanha = {
  id: number;
  nome: string;
  telefone: string | null;
  faixa: Faixa;
  diasSemViajar: number | null;
  ultimoDestino: string | null;
  aceitaNovidades: boolean;
  enviadoHa: number | null; // dias desde o último envio de recomendação
};

const NOME_FAIXA = Object.fromEntries(FAIXAS.map((f) => [f.id, f.descricao.split(":")[0]])) as Record<Faixa, string>;
const COR_FAIXA: Record<Faixa, string> = {
  recentes: "bg-emerald-100 text-emerald-800",
  atencao: "bg-amber-100 text-amber-800",
  risco: "bg-orange-100 text-orange-800",
  perdidos: "bg-slate-200 text-slate-700",
  "sem-viagens": "bg-slate-100 text-slate-500",
};
const brl = (v: number) => formatoNumero("pt-BR", { style: "currency", currency: "BRL" }).format(v);

export function GrupoCampanha({ viagem, clientes, faixaFiltro }: { viagem: ViagemAgenda; clientes: ClienteCampanha[]; faixaFiltro: Faixa | null }) {
  const [aberto, setAberto] = useState(true);
  const [editando, setEditando] = useState(false);
  const [modelo, setModelo] = useState<string | null>(null); // null = automático pela faixa de cada cliente
  const [enviados, setEnviados] = useState<Set<number>>(new Set());
  const [copiado, setCopiado] = useState<number | null>(null);

  const mensagem = (c: ClienteCampanha) =>
    aplicarModelo(modelo ?? modeloPadrao(c.faixa), { nome: c.nome, ultimoDestino: c.ultimoDestino, viagem });

  const aptos = useMemo(
    () => clientes.filter((c) => c.aceitaNovidades && linkWhatsApp(c.telefone, "x")),
    [clientes],
  );
  const pendentes = aptos.filter((c) => !enviados.has(c.id));

  async function enviar(c: ClienteCampanha) {
    const wa = linkWhatsApp(c.telefone, mensagem(c));
    if (!wa) return;
    window.open(wa, "_blank", "noopener");
    setEnviados((s) => new Set(s).add(c.id));
    await registrarEnvioWhatsApp({ clienteId: c.id, tipo: "recomendacao", detalhe: `${viagem.destino} (${viagem.data})` });
  }

  async function copiar(c: ClienteCampanha) {
    try {
      await navigator.clipboard.writeText(mensagem(c));
      setCopiado(c.id);
      setTimeout(() => setCopiado(null), 1500);
    } catch {
      /* sem área de transferência */
    }
  }

  return (
    <section className="cartao overflow-hidden" aria-label={`Campanha ${viagem.destino}`}>
      <header className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" onClick={() => setAberto((v) => !v)} className="flex min-w-0 items-start gap-3 text-left" aria-expanded={aberto}>
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primaria/10 text-primaria"><MapPin className="size-5" aria-hidden /></span>
          <span className="min-w-0">
            <span className="block truncate text-lg font-bold text-slate-900">{viagem.destino}</span>
            <span className="block text-sm text-slate-500">
              {viagem.data} · {brl(viagem.valor)} por pessoa · {NOME_CATEGORIA[viagem.categoria] ?? viagem.categoria}
            </span>
          </span>
          <ChevronDown className={clsx("mt-1 size-4 shrink-0 text-slate-400 transition", aberto && "rotate-180")} aria-hidden />
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
            <Users className="size-4" aria-hidden /> {clientes.length} cliente{clientes.length === 1 ? "" : "s"}
          </span>
          {pendentes.length ? (
            <button type="button" onClick={() => enviar(pendentes[0])} className="botao-primario bg-emerald-600">
              <Send className="size-4" aria-hidden /> Enviar ao próximo ({aptos.length - pendentes.length + 1} de {aptos.length})
            </button>
          ) : aptos.length ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700"><Check className="size-4" aria-hidden /> Todos enviados</span>
          ) : null}
        </div>
      </header>

      {aberto ? (
        <div className="p-5">
          <div className="mb-4 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-800">Mensagem</p>
              <button type="button" onClick={() => { setEditando((v) => !v); if (!modelo) setModelo(modeloPadrao(faixaFiltro ?? "atencao")); }} className="inline-flex items-center gap-1.5 text-sm font-medium text-primaria hover:underline">
                <Pencil className="size-3.5" aria-hidden /> {editando ? "Fechar edição" : "Editar mensagem do grupo"}
              </button>
            </div>
            {editando && modelo !== null ? (
              <div className="mt-3 space-y-2">
                <textarea value={modelo} onChange={(e) => setModelo(e.target.value.slice(0, 1000))} rows={4} className="campo resize-y" aria-label="Modelo da mensagem do grupo" />
                <p className="text-xs text-slate-500">
                  Variáveis preenchidas para cada cliente: {VARIAVEIS.join(" ")}.{" "}
                  <button type="button" onClick={() => { setModelo(null); setEditando(false); }} className="font-medium text-primaria hover:underline">Voltar à mensagem automática</button>
                </p>
              </div>
            ) : (
              <p className="mt-1 text-sm text-slate-500">
                {modelo === null
                  ? "Automática: quem viajou há pouco recebe \"Tudo bem?\"; quem sumiu recebe \"Que saudade de você\". O nome, o último destino e esta viagem entram sozinhos."
                  : "Personalizada para todo o grupo."}
              </p>
            )}
          </div>

          <ul className="divide-y divide-slate-100">
            {clientes.map((c) => {
              const msg = mensagem(c);
              const apto = c.aceitaNovidades && !!linkWhatsApp(c.telefone, "x");
              const feito = enviados.has(c.id);
              return (
                <li key={c.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:gap-4">
                  <div className="min-w-0 sm:w-56 sm:shrink-0">
                    <a href={`/clientes/${c.id}`} className="font-semibold text-slate-900 hover:text-primaria hover:underline">{c.nome}</a>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className={`selo ${COR_FAIXA[c.faixa]}`}>{NOME_FAIXA[c.faixa]}</span>
                      {c.diasSemViajar !== null ? <span className="text-slate-400">{c.diasSemViajar} dias</span> : null}
                    </div>
                    {c.enviadoHa !== null ? <p className="mt-1 text-xs text-amber-700">recomendação enviada há {c.enviadoHa} dia{c.enviadoHa === 1 ? "" : "s"}</p> : null}
                  </div>
                  <p className="min-w-0 flex-1 whitespace-pre-line text-sm text-slate-600">{msg}</p>
                  <div className="flex shrink-0 gap-1.5">
                    <button type="button" onClick={() => copiar(c)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200" aria-label={`Copiar mensagem para ${c.nome}`}>
                      {copiado === c.id ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />} {copiado === c.id ? "Copiada" : "Copiar"}
                    </button>
                    {apto ? (
                      <button type="button" onClick={() => enviar(c)} className={clsx("inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition", feito ? "bg-emerald-600 text-white" : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100")}>
                        {feito ? <Check className="size-3.5" aria-hidden /> : <MessageCircle className="size-3.5" aria-hidden />} {feito ? "Enviado" : "WhatsApp"}
                      </button>
                    ) : (
                      <span className="inline-flex items-center rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-400" title={c.aceitaNovidades ? "Sem telefone válido" : "Não autorizou receber novidades"}>
                        {c.aceitaNovidades ? "Sem telefone" : "Sem autorização"}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
