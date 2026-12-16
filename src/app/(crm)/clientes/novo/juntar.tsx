"use client";

import { useState, useTransition } from "react";
import { Merge } from "lucide-react";
import { juntarRepetidos } from "../actions";

/** Botão "Juntar": mantém o cadastro mais antigo e apaga os repetidos. */
export function BotaoJuntar({ grupos, rotulo }: { grupos: number[][]; rotulo: string }) {
  const [enviando, iniciar] = useTransition();
  const [resposta, setResposta] = useState<{ ok: boolean; mensagem: string } | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={enviando}
        onClick={() => iniciar(async () => setResposta(await juntarRepetidos(grupos)))}
        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-60"
      >
        <Merge className="size-3.5" aria-hidden /> {enviando ? "Juntando…" : rotulo}
      </button>
      {resposta ? <span className={`text-xs ${resposta.ok ? "text-emerald-700" : "text-red-700"}`}>{resposta.mensagem}</span> : null}
    </span>
  );
}
