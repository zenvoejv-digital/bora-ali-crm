"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "@/components/link";
import { CircleAlert, CircleCheck, ExternalLink, X } from "lucide-react";
import { editarCliente, fichaParaEditar, type FichaParaEditar } from "../actions";
import type { EstadoAcao } from "@/components/form-acao";
import { enterProximoCampo } from "@/lib/enter-proximo-campo";
import { formatarCpf } from "@/lib/cpf";

/** Janela para editar a ficha de um cliente já cadastrado sem sair da tela de cadastro. */
export function EditarRapido({ id, aoFechar, aoSalvar }: { id: number; aoFechar: () => void; aoSalvar: () => void }) {
  const [ficha, setFicha] = useState<FichaParaEditar | null | undefined>(undefined);

  useEffect(() => {
    let vivo = true;
    fichaParaEditar(id)
      .then((f) => vivo && setFicha(f))
      .catch(() => vivo && setFicha(null));
    return () => {
      vivo = false;
    };
  }, [id]);

  useEffect(() => {
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") aoFechar();
    }
    window.addEventListener("keydown", esc);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = overflow;
    };
  }, [aoFechar]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div role="dialog" aria-modal="true" aria-labelledby="editar-rapido-titulo" className="cartao w-full max-w-lg p-5 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 id="editar-rapido-titulo" className="text-base font-semibold text-slate-900">Editar ficha</h2>
            <p className="text-xs text-slate-500">Corrija ou complete os dados aqui mesmo.</p>
          </div>
          <button type="button" onClick={aoFechar} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label="Fechar">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {ficha === undefined ? (
          <p className="py-6 text-center text-sm text-slate-400">Carregando a ficha…</p>
        ) : ficha === null ? (
          <p className="py-6 text-center text-sm text-red-700">Não foi possível abrir esta ficha.</p>
        ) : (
          <FormFicha ficha={ficha} aoFechar={aoFechar} aoSalvar={aoSalvar} />
        )}
      </div>
    </div>,
    document.body,
  );
}

function FormFicha({ ficha, aoFechar, aoSalvar }: { ficha: FichaParaEditar; aoFechar: () => void; aoSalvar: () => void }) {
  const [estado, enviar, enviando] = useActionState<EstadoAcao, FormData>(editarCliente, null);
  const [cpf, setCpf] = useState(ficha.cpf ? formatarCpf(ficha.cpf) : "");
  const nomeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nomeRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!estado?.ok) return;
    aoSalvar();
    const t = setTimeout(aoFechar, 900);
    return () => clearTimeout(t);
  }, [estado, aoSalvar, aoFechar]);

  return (
    <form action={enviar} onKeyDown={enterProximoCampo} className="space-y-3">
      <input type="hidden" name="id" value={ficha.id} />
      {ficha.origem && ficha.origem !== "cadastro" ? (
        <p className="text-xs text-slate-500">Este cliente veio do site: se ele fizer outra reserva, os dados da reserva atualizam a ficha.</p>
      ) : null}
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-slate-700">Nome *</span>
        <input ref={nomeRef} name="nome" required minLength={3} maxLength={150} defaultValue={ficha.nome} className="campo" autoComplete="off" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">CPF</span>
          <input name="cpf" inputMode="numeric" maxLength={14} placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(formatarCpf(e.target.value))} className="campo" autoComplete="off" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Data de nascimento</span>
          <input name="nascimento" type="date" defaultValue={ficha.nascimento ?? ""} className="campo" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">WhatsApp</span>
          <input name="telefone" type="tel" maxLength={30} defaultValue={ficha.telefone ?? ""} className="campo" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">E-mail</span>
          <input name="email" type="email" maxLength={150} defaultValue={ficha.email ?? ""} className="campo" />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="mb-1 block font-medium text-slate-700">Cidade</span>
          <input name="cidade" maxLength={100} defaultValue={ficha.cidade ?? ""} className="campo" />
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-slate-700">Observações</span>
        <textarea name="observacoes" rows={2} maxLength={2000} defaultValue={ficha.observacoes ?? ""} className="campo" />
      </label>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" name="aceita_novidades" defaultChecked={ficha.aceita_novidades} className="size-4" /> Aceita receber novidades
      </label>
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button type="submit" disabled={enviando} className="botao-primario">
          {enviando ? "Salvando…" : "Salvar ficha"}
        </button>
        <button type="button" onClick={aoFechar} className="botao-secundario">
          Cancelar
        </button>
        <Link href={`/clientes/${ficha.id}`} target="_blank" className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700">
          Ficha completa <ExternalLink className="size-3" aria-hidden />
        </Link>
      </div>
      {estado?.mensagem ? (
        <p role={estado.ok ? "status" : "alert"} className={`flex items-center gap-1.5 text-sm ${estado.ok ? "text-emerald-700" : "text-red-700"}`}>
          {estado.ok ? <CircleCheck className="size-4" aria-hidden /> : <CircleAlert className="size-4" aria-hidden />}
          {estado.mensagem}
        </p>
      ) : null}
    </form>
  );
}
