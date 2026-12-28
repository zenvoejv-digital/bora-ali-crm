"use client";

import { useState, useTransition } from "react";
import { Receipt, Trash2 } from "lucide-react";
import type { ComprovanteDaLista } from "@/lib/reservas";
import { apagarComprovanteReserva, tirarComprovanteDoDrive } from "./actions";

type Props = {
  codigo: string;
  status: string;
  /** arquivo guardado no CRM; vazio = comprovante antigo, da pasta do Drive (só sai da reserva) */
  caminho: string;
  voltarPara: "" | "Aguardando sinal" | "Sinal pago";
};

/** Botão "Excluir comprovante". Se foi ele que confirmou o pagamento, pergunta se a situação volta. */
export function ExcluirComprovante({ codigo, caminho, status, voltarPara }: Props) {
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState("");
  const [excluindo, iniciar] = useTransition();
  function excluir(voltar: boolean) {
    setErro("");
    iniciar(async () => {
      const r = caminho ? await apagarComprovanteReserva(codigo, caminho, voltar) : await tirarComprovanteDoDrive(codigo);
      if (!r.ok) setErro(r.mensagem);
    });
  }
  if (!aberto)
    return (
      <button type="button" onClick={() => setAberto(true)} className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-white px-2 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50">
        <Trash2 className="size-3.5" aria-hidden /> Excluir comprovante
      </button>
    );
  const vermelho = "rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60";
  const claro = "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60";
  return (
    <div className="w-full rounded-lg bg-red-50 p-2 text-xs text-red-900 ring-1 ring-red-200">
      <p>
        <b>Excluir este comprovante?</b>{" "}
        {caminho ? "O arquivo é apagado e não dá para desfazer." : "Ele sai da reserva, mas o arquivo continua na pasta do Drive. A situação não muda."}
        {voltarPara ? ` A reserva está como "${status}" por causa dele.` : ""}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {voltarPara ? <button type="button" disabled={excluindo} onClick={() => excluir(true)} className={vermelho}>Excluir e voltar para {voltarPara}</button> : null}
        <button type="button" disabled={excluindo} onClick={() => excluir(false)} className={voltarPara ? claro : vermelho}>{voltarPara ? `Excluir e manter ${status}` : "Sim, excluir"}</button>
        <button type="button" disabled={excluindo} onClick={() => { setAberto(false); setErro(""); }} className={claro}>Cancelar</button>
      </div>
      {excluindo ? <p className="mt-1">Excluindo…</p> : null}
      {erro ? <p role="alert" className="mt-1 font-semibold">{erro}</p> : null}
    </div>
  );
}

/** Todos os comprovantes da reserva (CRM e Drive), cada um com o link e o botão de excluir. */
export function ComprovantesDaReserva({ codigo, status, itens, driveUrl, pode }: { codigo: string; status: string; itens: ComprovanteDaLista[]; driveUrl: string; pode: boolean }) {
  if (!itens.length && !driveUrl) return null;
  const link = "inline-flex items-center gap-1 text-xs font-semibold text-primaria hover:underline";
  return (
    <ul className="w-full space-y-1.5">
      {itens.map((x, i) => (
        <li key={x.caminho} className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <a href={`/documento/comprovante?c=${encodeURIComponent(codigo)}&i=${i}`} target="_blank" rel="noopener noreferrer" className={link}>
            <Receipt className="size-3.5" aria-hidden /> {x.rotulo}
          </a>
          {pode ? <ExcluirComprovante codigo={codigo} caminho={x.caminho} status={status} voltarPara={x.voltarPara} /> : null}
        </li>
      ))}
      {driveUrl ? (
        <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <a href={driveUrl} target="_blank" rel="noopener noreferrer" className={link}><Receipt className="size-3.5" aria-hidden /> Comprovante (Drive)</a>
          {pode ? <ExcluirComprovante codigo={codigo} caminho="" status={status} voltarPara="" /> : null}
        </li>
      ) : null}
    </ul>
  );
}
