"use client";

import { FileSpreadsheet } from "lucide-react";
import { gerarXlsx } from "@/lib/xlsx";
import { abasCompanhia, nomeArquivoCompanhia, type GrupoCompanhia } from "@/lib/lista-companhia";

/** Baixa a lista para a companhia de ônibus em Excel, com RG. Usa o que já está na tela, com as edições salvas. */
export function BotaoExcel({ salvando, destino, data, grupos, dois, ver }: { salvando: boolean; destino: string; data: string; grupos: GrupoCompanhia[]; dois: boolean; ver: 0 | 1 | 2 }) {
  function baixar() {
    const arquivo = new Blob([gerarXlsx(abasCompanhia(destino, data, grupos, dois))], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(arquivo);
    const a = document.createElement("a");
    a.href = url;
    a.download = nomeArquivoCompanhia(destino, data, ver);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  return (
    <button type="button" disabled={salvando} onClick={baixar} className="botao-secundario disabled:opacity-60">
      <FileSpreadsheet className="size-4" aria-hidden /> {salvando ? "Salvando…" : "Excel para a companhia de ônibus"}
    </button>
  );
}
