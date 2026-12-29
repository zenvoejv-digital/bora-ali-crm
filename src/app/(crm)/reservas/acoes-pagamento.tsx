"use client";

import { useActionState, useState, useTransition } from "react";
import { CalendarClock, CircleCheck, FileSignature, MessageCircle, Paperclip, Trash2 } from "lucide-react";
import { PRAZO_COBRANCA, prazo24h } from "@/lib/mensagens-reserva";
import { BotaoContrato } from "./cobranca";
import { chaveCobranca, chaveContrato, marcarEnvio, useTrava } from "@/components/trava-envio";
import { diaHora } from "@/lib/trava-envio";
import { anexarComprovante, darNovoPrazo, marcarPerdida, mudarStatusReserva, registrarCobranca, registrarEnvioContrato } from "./actions";
import { formatoData } from "@/lib/intl";

type Props = {
  codigo: string;
  status: string;
  podeMudar: boolean;
  /** comprovante cujo valor não bateu: o gestor decide */
  decidir?: "" | "lendo" | "gestor";
  decidirTexto?: string;
  /** WhatsApp com a confirmação e o contrato para assinar (vazio: já assinou ou ainda não pagou) */
  enviarContrato?: string;
  /** quando o contrato foi mandado pela última vez (ISO) */
  contratoEnviadoEm?: string;
  /** última cobrança que ainda vale (ISO): os botões de cobrar ficam desativados por 24 horas */
  cobradoEm?: string;
  /** WhatsApp cobrando a reserva vencida (valor + link do site para mandar o comprovante) */
  cobrarVencida?: string;
  /** WhatsApp cobrando o restante (sinal pago) ou o valor inteiro (sem sinal), com o Pix copia e cola */
  cobrarRestante?: string;
  cobrarTotal?: string;
  cobrarSinal?: string;
  /** reserva feita na loja: marca o pagamento recebido ali e abre o WhatsApp do cliente com o contrato */
  pagoNaLoja?: { sinal: string; total: string };
  rotuloSinal?: string;
  rotuloRestante?: string;
  rotuloTotal?: string;
};

function hojeISO() {
  return formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

/**
 * Anexar o comprovante, marcar como pago, dar novo prazo ou excluir como perdida, direto da lista.
 * O envio do comprovante pelo site continua igual.
 */
export function AcoesPagamento({ codigo, status, podeMudar, decidir = "", decidirTexto = "", enviarContrato = "", contratoEnviadoEm = "", cobradoEm = "", cobrarVencida = "", cobrarRestante = "", cobrarTotal = "", cobrarSinal = "", rotuloSinal = "", pagoNaLoja, rotuloRestante = "", rotuloTotal = "" }: Props) {
  const [estado, enviar, enviando] = useActionState(anexarComprovante, null);
  const chaveCob = chaveCobranca(codigo, status);
  const cobranca = useTrava(chaveCob, cobradoEm);
  const cobrar = (tipo: "restante" | "total" | "sinal" | "vencida") => { marcarEnvio(chaveCob); void registrarCobranca(codigo, tipo); };
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [salvando, iniciar] = useTransition();
  const [abrirPrazo, setAbrirPrazo] = useState(false);
  const [data, setData] = useState("");
  // cancelada (perdida) é tratada como vencida: volta com comprovante, novo prazo ou pago
  const vencida = status === "Prazo vencido" || status === "Cancelada";
  const pendente = vencida || status === "Aguardando sinal";
  const temPrazo = pendente || status === "Sinal pago";

  function rodar(f: () => Promise<{ ok: boolean; mensagem: string }>) {
    setMsg(null);
    iniciar(async () => {
      const r = await f();
      setMsg({ ok: r.ok, t: r.mensagem });
      if (r.ok) setAbrirPrazo(false);
    });
  }

  function marcar(novo: "Sinal pago" | "Pago") {
    if (!window.confirm(`Marcar a reserva ${codigo} como "${novo}"?${vencida ? " A vaga volta a contar." : ""}`)) return;
    rodar(() => mudarStatusReserva(codigo, novo));
  }

  function perdida() {
    if (!window.confirm(`Reserva ${codigo} perdida?\n\nEla será EXCLUÍDA do CRM (com o comprovante e o contrato guardados aqui) e a vaga volta para o site. A planilha guarda a linha como "Cancelada". Não dá para desfazer.`)) return;
    rodar(() => marcarPerdida(codigo));
  }

  return (
    <div className="mt-2 space-y-1.5">
      {decidir === "gestor" ? (
        <p className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">
          <b>Em andamento, você decide:</b> {decidirTexto || "o valor do comprovante não bateu com o sinal nem com o total."} Marque sinal pago ou pago, dê um novo prazo ou exclua como perdida.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5">
        <form action={enviar}>
          <input type="hidden" name="codigo" value={codigo} />
          <span className="inline-flex items-center gap-1">
            <select
              name="parte"
              defaultValue=""
              aria-label="De qual pagamento é o comprovante"
              title="Automático: o valor lido diz se é o sinal, o restante ou a viagem toda. Escolha uma parte só se quiser forçar quando o valor não bater."
              className="rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-xs text-slate-600"
            >
              <option value="">Automático (pelo valor)</option>
              <option value="sinal">Sinal</option>
              <option value="restante">Restante</option>
              <option value="total">Valor total</option>
            </select>
            <label
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 ${enviando ? "bg-slate-50 text-slate-400 ring-slate-200" : "bg-white text-primaria ring-primaria/30 hover:bg-primaria/5"}`}
            >
              <Paperclip className="size-3.5" aria-hidden />
              {enviando ? "Lendo o valor…" : "Anexar comprovante"}
              <input
                type="file"
                name="arquivo"
                accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
                className="sr-only"
                disabled={enviando}
                onChange={(e) => e.currentTarget.form?.requestSubmit()}
              />
            </label>
          </span>
        </form>
        {podeMudar && pendente ? (
          <>
            <button type="button" disabled={salvando} onClick={() => marcar("Sinal pago")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100 disabled:opacity-60">
              <CircleCheck className="size-3.5" aria-hidden /> Sinal pago
            </button>
            <button type="button" disabled={salvando} onClick={() => marcar("Pago")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
              <CircleCheck className="size-3.5" aria-hidden /> Pago
            </button>
          </>
        ) : podeMudar && status === "Sinal pago" ? (
          <button type="button" disabled={salvando} onClick={() => marcar("Pago")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
            <CircleCheck className="size-3.5" aria-hidden /> Quitou: Pago
          </button>
        ) : null}
        {cobranca.ate ? (
          <button type="button" disabled title="Para não cobrar a mesma pessoa duas vezes, os botões de cobrar voltam 24 horas depois." className="inline-flex cursor-not-allowed items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-600">
            <MessageCircle className="size-3.5" aria-hidden /> Cobrado {diaHora(cobranca.em)} · libera {diaHora(cobranca.ate)}
          </button>
        ) : null}
        {cobrarVencida && !cobranca.ate ? (
          <a
            href={cobrarVencida}
            target="_blank"
            rel="noopener noreferrer"
            // o prazo de 24 horas conta a partir do clique
            onClick={(e) => { e.currentTarget.href = cobrarVencida.replace(encodeURIComponent(PRAZO_COBRANCA), encodeURIComponent(prazo24h())); cobrar("vencida"); }}
            title="Abre o WhatsApp com a cobrança: valor, prazo de 24 horas e o link de pagamento do site"
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <MessageCircle className="size-3.5" aria-hidden /> Cobrar no WhatsApp
          </a>
        ) : null}
        {cobrarRestante && !cobranca.ate ? (
          <a href={cobrarRestante} target="_blank" rel="noopener noreferrer" onClick={() => cobrar("restante")} title="Abre o WhatsApp com o valor do restante, o Pix copia e cola e o link para mandar o comprovante" className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">
            <MessageCircle className="size-3.5" aria-hidden /> Cobrar restante{rotuloRestante ? ` · ${rotuloRestante}` : ""}
          </a>
        ) : null}
        {podeMudar && pagoNaLoja?.sinal ? (
          <a
            href={pagoNaLoja.sinal}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => { marcarEnvio(chaveContrato(codigo)); void mudarStatusReserva(codigo, "Sinal pago").then(() => registrarEnvioContrato(codigo)); }}
            title="Marca o sinal como pago e abre o WhatsApp do cliente com a confirmação e o contrato para assinar"
            className="inline-flex items-center gap-1 rounded-lg bg-primaria px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
          >
            <FileSignature className="size-3.5" aria-hidden /> Sinal pago na loja · enviar contrato
          </a>
        ) : null}
        {podeMudar && pagoNaLoja?.total ? (
          <a
            href={pagoNaLoja.total}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => { marcarEnvio(chaveContrato(codigo)); void mudarStatusReserva(codigo, "Pago").then(() => registrarEnvioContrato(codigo)); }}
            title="Marca a reserva como paga e abre o WhatsApp do cliente com a confirmação e o contrato para assinar"
            className="inline-flex items-center gap-1 rounded-lg bg-primaria px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
          >
            <FileSignature className="size-3.5" aria-hidden /> Pago tudo na loja · enviar contrato
          </a>
        ) : null}
        {cobrarSinal && !cobranca.ate ? (
          <a href={cobrarSinal} target="_blank" rel="noopener noreferrer" onClick={() => cobrar("sinal")} title="Abre o WhatsApp com o resumo da reserva, o Pix copia e cola do sinal e o link para mandar o comprovante" className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">
            <MessageCircle className="size-3.5" aria-hidden /> Cobrar sinal{rotuloSinal ? ` · ${rotuloSinal}` : ""}
          </a>
        ) : null}
        {cobrarTotal && !cobranca.ate ? (
          <a href={cobrarTotal} target="_blank" rel="noopener noreferrer" onClick={() => cobrar("total")} title="Abre o WhatsApp com o valor inteiro, o Pix copia e cola e o link para mandar o comprovante" className="inline-flex items-center gap-1 rounded-lg border border-emerald-600 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">
            <MessageCircle className="size-3.5" aria-hidden /> Cobrar valor inteiro{rotuloTotal ? ` · ${rotuloTotal}` : ""}
          </a>
        ) : null}
        {enviarContrato ? <BotaoContrato codigo={codigo} link={enviarContrato} enviadoEm={contratoEnviadoEm} /> : null}
        {podeMudar && temPrazo ? (
          <button type="button" disabled={salvando} onClick={() => setAbrirPrazo((v) => !v)} aria-expanded={abrirPrazo} className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-60">
            <CalendarClock className="size-3.5" aria-hidden /> {vencida ? "Novo prazo" : "Mudar prazo"}
          </button>
        ) : null}
        {podeMudar && pendente ? (
          <button type="button" disabled={salvando} onClick={perdida} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-60">
            <Trash2 className="size-3.5" aria-hidden /> Perdida: excluir
          </button>
        ) : null}
      </div>
      {abrirPrazo ? (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 p-2">
          <label className="text-xs text-slate-600">
            {status === "Sinal pago" ? "Quitar até" : "Novo prazo até"}
            <input type="date" min={hojeISO()} value={data} onChange={(e) => setData(e.target.value)} className="ml-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs" />
          </label>
          <button
            type="button"
            disabled={salvando || !data}
            onClick={() => rodar(() => darNovoPrazo(codigo, data))}
            className="rounded-lg bg-primaria px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            Salvar prazo
          </button>
          <span className="text-[11px] text-slate-500">A reserva volta a ficar em andamento (aguardando sinal, ou sinal pago se o sinal já foi pago).</span>
        </div>
      ) : null}
      {salvando ? <p className="text-[11px] text-slate-400">Salvando…</p> : null}
      {estado ? <p role="status" className={`text-[11px] ${estado.ok ? "text-emerald-700" : "text-red-700"}`}>{estado.mensagem}</p> : null}
      {msg ? <p role="status" className={`text-[11px] ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.t}</p> : null}
    </div>
  );
}
