"use client";

import { useActionState, useState, useTransition } from "react";
import { Copy, Paperclip, Trash2 } from "lucide-react";
import { anexarComprovante, apagarComprovanteReserva, escolherAutorizacao, marcarAutorizacaoEntregue, marcarPixConferido } from "../actions";

export function AnexarComprovante({ codigo, sugestao }: { codigo: string; sugestao: "sinal" | "restante" | "total" }) {
  const [estado, enviar, enviando] = useActionState(anexarComprovante, null);
  return (
    <form action={enviar} className="space-y-2">
      <input type="hidden" name="codigo" value={codigo} />
      <label className="flex items-center gap-2 text-xs text-slate-600">
        Este comprovante é do
        <select name="parte" defaultValue={sugestao} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs">
          <option value="sinal">sinal</option>
          <option value="restante">restante</option>
          <option value="total">valor total</option>
        </select>
      </label>
      <label className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-3 py-3 text-sm text-slate-600 hover:border-primaria hover:text-primaria">
        <Paperclip className="size-4" aria-hidden />
        <span>{enviando ? "Guardando…" : "Anexar comprovante (foto ou PDF que chegou no WhatsApp)"}</span>
        <input
          type="file"
          name="arquivo"
          accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
          className="sr-only"
          disabled={enviando}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
        />
      </label>
      {estado ? <p role="status" className={`text-xs ${estado.ok ? "text-emerald-700" : "text-red-700"}`}>{estado.mensagem}</p> : null}
    </form>
  );
}

/** Apagar um comprovante colocado errado. Se foi ele que confirmou o pagamento, pergunta se a situação volta. */
export function ApagarComprovante({ codigo, caminho, status, voltarPara }: { codigo: string; caminho: string; status: string; voltarPara: "" | "Aguardando sinal" | "Sinal pago" }) {
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState("");
  const [apagando, iniciar] = useTransition();
  function apagar(voltar: boolean) {
    setErro("");
    iniciar(async () => {
      const r = await apagarComprovanteReserva(codigo, caminho, voltar);
      if (!r.ok) setErro(r.mensagem);
    });
  }
  if (!aberto)
    return (
      <button type="button" onClick={() => setAberto(true)} className="mt-1 inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs font-medium text-red-700 hover:bg-red-50">
        <Trash2 className="size-3" aria-hidden /> Apagar
      </button>
    );
  const vermelho = "rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60";
  const claro = "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60";
  return (
    <div className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-900 ring-1 ring-red-200">
      <p><b>Apagar este comprovante?</b> O arquivo é excluído e não dá para desfazer.{voltarPara ? ` A reserva está como "${status}" por causa dele.` : ""}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {voltarPara ? <button type="button" disabled={apagando} onClick={() => apagar(true)} className={vermelho}>Apagar e voltar para {voltarPara}</button> : null}
        <button type="button" disabled={apagando} onClick={() => apagar(false)} className={voltarPara ? claro : vermelho}>{voltarPara ? `Apagar e manter ${status}` : "Apagar comprovante"}</button>
        <button type="button" disabled={apagando} onClick={() => { setAberto(false); setErro(""); }} className={claro}>Cancelar</button>
      </div>
      {apagando ? <p className="mt-1">Apagando…</p> : null}
      {erro ? <p role="alert" className="mt-1 font-semibold">{erro}</p> : null}
    </div>
  );
}

export function PixConferido({ codigo, conferido, pode, parte = "sinal", rotulo = "Pix conferido no Bradesco" }: { codigo: string; conferido: boolean; pode: boolean; parte?: "sinal" | "restante"; rotulo?: string }) {
  const [v, setV] = useState(conferido);
  const [, iniciar] = useTransition();
  return (
    <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
      <input
        type="checkbox"
        className="size-4"
        checked={v}
        disabled={!pode}
        onChange={(e) => {
          const novo = e.target.checked;
          setV(novo);
          iniciar(() => marcarPixConferido(codigo, novo, parte));
        }}
      />
      {rotulo}
    </label>
  );
}

export function EscolhaAutorizacao({ codigo, ordem, escolha, pode }: { codigo: string; ordem: number; escolha: boolean | null; pode: boolean }) {
  const [v, setV] = useState<"sim" | "nao" | "auto">(escolha === true ? "sim" : escolha === false ? "nao" : "auto");
  const [salvando, iniciar] = useTransition();
  return (
    <label className="text-xs text-slate-600">
      Pedir autorização:{" "}
      <select
        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
        value={v}
        disabled={!pode || salvando}
        onChange={(e) => {
          const novo = e.target.value as "sim" | "nao" | "auto";
          setV(novo);
          iniciar(() => escolherAutorizacao(codigo, ordem, novo));
        }}
      >
        <option value="auto">Automático (pela regra)</option>
        <option value="sim">Sim, pedir</option>
        <option value="nao">Não pedir</option>
      </select>
    </label>
  );
}

export function AutorizacaoEntregue({ codigo, ordem, entregue }: { codigo: string; ordem: number; entregue: boolean }) {
  const [v, setV] = useState(entregue);
  const [, iniciar] = useTransition();
  return (
    <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
      <input
        type="checkbox"
        className="size-4"
        checked={v}
        onChange={(e) => {
          const novo = e.target.checked;
          setV(novo);
          iniciar(() => marcarAutorizacaoEntregue(codigo, ordem, novo));
        }}
      />
      Entregue no embarque
    </label>
  );
}

export function CopiarLink({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setOk(true);
          setTimeout(() => setOk(false), 2000);
        } catch {
          /* sem área de transferência */
        }
      }}
      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
    >
      <Copy className="size-3.5" aria-hidden /> {ok ? "Copiado ✓" : rotulo}
    </button>
  );
}
