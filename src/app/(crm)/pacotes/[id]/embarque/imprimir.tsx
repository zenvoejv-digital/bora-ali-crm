"use client";

import { Printer } from "lucide-react";

export function BotaoImprimir() {
  return (
    <button type="button" onClick={() => window.print()} className="botao-primario">
      <Printer className="size-4" aria-hidden /> Imprimir / salvar PDF
    </button>
  );
}
