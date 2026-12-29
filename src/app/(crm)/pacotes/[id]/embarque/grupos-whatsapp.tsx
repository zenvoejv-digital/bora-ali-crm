"use client";

import { useMemo, useState } from "react";
import { Check, Copy, MessageCircle, UserPlus } from "lucide-react";
import { aguardandoSinal, arquivoContatos, gruposDeEmbarque, nomeDoArquivo, nomeDoGrupo, telefoneLegivel } from "@/lib/grupos-whatsapp";
import type { LinhaLista } from "./lista";

const BOTAO = "inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200";

/** Telefones por ponto de embarque, prontos para virar grupo no WhatsApp. */
export function GruposWhatsApp({ destino, dataIda, linhas }: { destino: string; dataIda: string; linhas: LinhaLista[] }) {
  const [comAguardando, setComAguardando] = useState(false);
  const [copiado, setCopiado] = useState("");
  const [erro, setErro] = useState("");
  const aguardando = linhas.filter((l) => aguardandoSinal(l.status)).length;
  const grupos = useMemo(
    () => gruposDeEmbarque(comAguardando ? linhas : linhas.filter((l) => !aguardandoSinal(l.status))),
    [linhas, comAguardando],
  );

  async function copiar(chave: string, texto: string) {
    setErro("");
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(chave);
      setTimeout(() => setCopiado((c) => (c === chave ? "" : c)), 1500);
    } catch {
      setErro("O navegador não deixou copiar. Selecione o texto e copie à mão.");
    }
  }

  function baixar(nome: string, conteudo: string) {
    const url = URL.createObjectURL(new Blob([conteudo], { type: "text/vcard;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  const icone = (chave: string) => (copiado === chave ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />);

  return (
    <details className="cartao mb-4 p-4 print:hidden">
      <summary className="cursor-pointer text-sm font-semibold text-slate-900"><MessageCircle className="mr-1 inline size-4" aria-hidden /> Grupos do WhatsApp por ponto de embarque</summary>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>No celular da agência, toque em <b>Salvar contatos</b> e abra o arquivo para importar todos de uma vez.</li>
        <li>Toque em <b>Copiar nome do grupo</b>. No WhatsApp, crie um grupo novo e cole o nome na busca: aparecem só os contatos desse ponto.</li>
        <li>Marque todos e cole o mesmo nome como nome do grupo.</li>
      </ol>
      {aguardando ? (
        <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" className="size-4" checked={comAguardando} onChange={(e) => setComAguardando(e.target.checked)} />
          Incluir quem ainda está aguardando sinal ({aguardando} passageiro{aguardando === 1 ? "" : "s"})
        </label>
      ) : null}
      {erro ? <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{erro}</p> : null}
      {!grupos.length ? <p className="mt-3 text-sm text-slate-500">Nenhum passageiro com sinal pago nesta viagem.</p> : null}
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {grupos.map((g) => {
          const nome = nomeDoGrupo(destino, dataIda, g.curto);
          return (
            <section key={g.ponto} aria-label={g.ponto} className="min-w-0 rounded-xl border border-slate-200 p-3">
              <h2 className="text-sm font-bold text-slate-900">{g.ponto} <span className="font-medium text-slate-500">· {g.contatos.length} contato{g.contatos.length === 1 ? "" : "s"}</span></h2>
              <p className="mt-0.5 break-words text-xs text-slate-500">Nome do grupo: {nome}</p>
              {g.contatos.length ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => baixar(nomeDoArquivo(nome), arquivoContatos(nome, g.contatos))} className="botao-primario"><UserPlus className="size-4" aria-hidden /> Salvar contatos</button>
                  <button type="button" onClick={() => copiar(`${g.ponto}-nome`, nome)} className={BOTAO}>{icone(`${g.ponto}-nome`)} {copiado === `${g.ponto}-nome` ? "Copiado" : "Copiar nome do grupo"}</button>
                  <button type="button" onClick={() => copiar(`${g.ponto}-num`, g.contatos.map((c) => telefoneLegivel(c.telefone)).join("\n"))} className={BOTAO}>{icone(`${g.ponto}-num`)} {copiado === `${g.ponto}-num` ? "Copiados" : "Copiar números"}</button>
                </div>
              ) : null}
              <ul className="mt-2 divide-y divide-slate-100 text-xs text-slate-700">
                {g.contatos.map((c) => (
                  <li key={c.telefone} className="flex flex-wrap justify-between gap-x-3 py-1">
                    <span>{c.nome}{c.pessoas.length > 1 ? <span className="text-slate-500"> + {c.pessoas.length - 1} no mesmo número</span> : null}</span>
                    <span className="whitespace-nowrap tabular-nums">{telefoneLegivel(c.telefone)}</span>
                  </li>
                ))}
              </ul>
              {g.semTelefone.length ? <p className="mt-2 text-xs font-semibold text-amber-700">Sem telefone válido: {g.semTelefone.join(", ")}. Corrija na lista abaixo.</p> : null}
            </section>
          );
        })}
      </div>
    </details>
  );
}
