"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { enterProximoCampo } from "@/lib/enter-proximo-campo";

export type EstadoAcao = { ok: boolean; mensagem?: string } | null;

/** Formulário ligado a uma Server Action: mostra erro/sucesso e limpa os campos quando dá certo. */
export function FormAcao({
  acao,
  children,
  botao,
  className,
  limparAoSalvar = true,
}: {
  acao: (estado: EstadoAcao, dados: FormData) => Promise<EstadoAcao>;
  children: ReactNode;
  botao: string;
  className?: string;
  limparAoSalvar?: boolean;
}) {
  const [estado, enviar, enviando] = useActionState(acao, null);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (estado?.ok && limparAoSalvar) ref.current?.reset();
  }, [estado, limparAoSalvar]);

  return (
    <form ref={ref} action={enviar} onKeyDown={enterProximoCampo} className={className ?? "space-y-3"}>
      {children}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button type="submit" disabled={enviando} className="botao-primario">
          {enviando ? "Salvando…" : botao}
        </button>
        {estado?.mensagem ? (
          <p role={estado.ok ? "status" : "alert"} className={`flex items-center gap-1.5 text-sm ${estado.ok ? "text-emerald-700" : "text-red-700"}`}>
            {estado.ok ? <CircleCheck className="size-4" aria-hidden /> : <CircleAlert className="size-4" aria-hidden />}
            {estado.mensagem}
          </p>
        ) : null}
      </div>
    </form>
  );
}

export function Campo({ rotulo, children, dica }: { rotulo: string; children: ReactNode; dica?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{rotulo}</span>
      {children}
      {dica ? <span className="mt-1 block text-xs text-slate-400">{dica}</span> : null}
    </label>
  );
}
