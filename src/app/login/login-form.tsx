"use client";

import { useActionState, useState } from "react";
import { CircleAlert, Eye, EyeOff, LoaderCircle, Lock, Mail } from "lucide-react";
import { entrar } from "./actions";
import type { EstadoLogin } from "@/lib/validacao/login";

export function LoginForm({ next }: { next?: string }) {
  const [estado, acao, enviando] = useActionState<EstadoLogin, FormData>(entrar, {});
  const [verSenha, setVerSenha] = useState(false);

  return (
    <form action={acao} className="space-y-5" noValidate>
      {next ? <input type="hidden" name="next" value={next} /> : null}

      {estado.erro ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{estado.erro}</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="email" className="text-sm font-medium text-slate-700">
          E-mail
        </label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            defaultValue={estado.email}
            placeholder="voce@boraali.com.br"
            aria-invalid={Boolean(estado.campos?.email)}
            aria-describedby={estado.campos?.email ? "email-erro" : undefined}
            className="campo pl-10"
          />
        </div>
        {estado.campos?.email ? (
          <p id="email-erro" className="text-xs text-red-600">{estado.campos.email}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="senha" className="text-sm font-medium text-slate-700">
          Senha
        </label>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            id="senha"
            name="senha"
            type={verSenha ? "text" : "password"}
            autoComplete="current-password"
            required
            placeholder="Sua senha"
            aria-invalid={Boolean(estado.campos?.senha)}
            aria-describedby={estado.campos?.senha ? "senha-erro" : undefined}
            className="campo px-10"
          />
          <button
            type="button"
            onClick={() => setVerSenha((v) => !v)}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label={verSenha ? "Esconder senha" : "Mostrar senha"}
          >
            {verSenha ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        {estado.campos?.senha ? (
          <p id="senha-erro" className="text-xs text-red-600">{estado.campos.senha}</p>
        ) : null}
      </div>

      <button type="submit" disabled={enviando} className="botao-primario w-full py-3">
        {enviando ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
        {enviando ? "Entrando..." : "Entrar"}
      </button>
    </form>
  );
}
