"use client";

import { Printer } from "lucide-react";

/** Só imprime depois que todas as edições da lista foram salvas. */
export function BotaoImprimir({ salvando }: { salvando: boolean }) {
  return (
    <button type="button" disabled={salvando} onClick={() => window.print()} className="botao-primario ml-auto disabled:opacity-60">
      <Printer className="size-4" aria-hidden /> {salvando ? "Salvando…" : "Imprimir / salvar PDF"}
    </button>
  );
}
