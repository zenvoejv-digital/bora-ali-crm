"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Merge } from "lucide-react";
import { BuscaCliente, type OpcaoCliente } from "@/components/busca-cliente";
import { juntarCom } from "../actions";

/** Junta este cliente com outro cadastro da mesma pessoa. Fica o mais antigo. */
export function JuntarCom({ clienteId, criadoEm, opcoes }: { clienteId: number; criadoEm: string; opcoes: (OpcaoCliente & { criadoEm: string })[] }) {
  const router = useRouter();
  const [outro, setOutro] = useState<OpcaoCliente | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [erro, setErro] = useState("");
  const [enviando, iniciar] = useTransition();

  const dadosOutro = outro ? opcoes.find((o) => o.id === outro.id) : undefined;
  const esteFica = dadosOutro ? criadoEm < dadosOutro.criadoEm || (criadoEm === dadosOutro.criadoEm && clienteId < dadosOutro.id) : true;

  function juntar() {
    if (!outro) return;
    setErro("");
    iniciar(async () => {
      const r = await juntarCom(clienteId, outro.id);
      if (!r.ok || !r.manteve) {
        setErro(r.mensagem);
        setConfirmar(false);
        return;
      }
      router.replace(`/clientes/${r.manteve}?juntado=1`);
    });
  }

  return (
    <details className="mt-4 border-t border-slate-100 pt-3">
      <summary className="cursor-pointer text-sm font-semibold text-slate-600">Cadastro repetido? Juntar com…</summary>
      <div className="mt-3 space-y-3">
        <BuscaCliente
          opcoes={opcoes}
          excluir={clienteId}
          name="juntar_com"
          placeholder="Busque o outro cadastro desta pessoa…"
          aoEscolher={(c) => {
            setOutro(c);
            setConfirmar(false);
          }}
        />
        {outro ? (
          <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            <p>
              Fica o cadastro <strong>mais antigo</strong> ({esteFica ? "este" : outro.nome}). O outro é apagado depois de passar para ele o CPF, dados que faltam,
              viagens, reservas e atendimentos.
            </p>
            {!confirmar ? (
              <button type="button" onClick={() => setConfirmar(true)} className="botao-secundario mt-2">
                <Merge className="size-4" aria-hidden /> Juntar
              </button>
            ) : (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="font-medium">Tem certeza? Não dá para desfazer.</span>
                <button type="button" disabled={enviando} onClick={juntar} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60">
                  {enviando ? "Juntando…" : "Sim, juntar"}
                </button>
                <button type="button" onClick={() => setConfirmar(false)} className="text-xs font-medium underline">Cancelar</button>
              </div>
            )}
          </div>
        ) : null}
        {erro ? <p role="alert" className="text-sm text-red-700">{erro}</p> : null}
      </div>
    </details>
  );
}
