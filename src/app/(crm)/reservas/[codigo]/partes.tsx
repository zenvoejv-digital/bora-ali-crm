"use client";

import { useActionState, useState, useTransition } from "react";
import { Copy, Paperclip } from "lucide-react";
import { anexarComprovante, escolherAutorizacao, marcarAutorizacaoEntregue, marcarPixConferido } from "../actions";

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
