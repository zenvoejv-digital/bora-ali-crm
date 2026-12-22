"use client";

import { useMemo, useState, useTransition } from "react";
import { salvarCampoLista, type CampoLista } from "./actions";

export type LinhaLista = {
  codigo: string; ordem: number; contratante: boolean; nomeContratante: string; embarqueGrupo: string; tamanhoGrupo: number;
  nome: string; cpf: string; rg: string; nascimento: string; idade: number | null; telefone: string; embarque: string;
  assento: string; obs: string; status: string; menor: string;
};

type Ordem = "embarque" | "assento" | "nome";

/** Lista de passageiros editável: clique numa célula, digite e saia do campo para salvar. Na impressão vira uma tabela simples. */
export function ListaPassageiros({ viagemId, linhas }: { viagemId: string; linhas: LinhaLista[] }) {
  const [dados, setDados] = useState(linhas);
  const [ordem, setOrdem] = useState<Ordem>("embarque");
  const [estado, setEstado] = useState<Record<string, "salvando" | "ok" | "erro">>({});
  const [, iniciar] = useTransition();

  const lista = useMemo(() => {
    const l = [...dados];
    if (ordem === "assento") {
      const num = (s: string) => (/^\d+/.test(s) ? Number(/^\d+/.exec(s)![0]) : Number.MAX_SAFE_INTEGER);
      l.sort((a, b) => num(a.assento) - num(b.assento) || a.assento.localeCompare(b.assento) || a.nome.localeCompare(b.nome));
    } else if (ordem === "nome") l.sort((a, b) => a.nome.localeCompare(b.nome));
    return l;
  }, [dados, ordem]);

  const repetidos = useMemo(() => {
    const c: Record<string, number> = {};
    dados.forEach((d) => { const k = d.assento.trim().toUpperCase(); if (k) c[k] = (c[k] ?? 0) + 1; });
    return new Set(Object.keys(c).filter((k) => c[k] > 1));
  }, [dados]);

  function salvar(l: LinhaLista, campo: CampoLista, valor: string) {
    const antes = String(l[campo as keyof LinhaLista] ?? "");
    if (valor.trim() === antes.trim()) return;
    const chave = `${l.codigo}-${l.ordem}-${campo}`;
    setDados((ds) => ds.map((d) => (d.codigo === l.codigo && d.ordem === l.ordem ? { ...d, [campo]: valor } : d)));
    setEstado((e) => ({ ...e, [chave]: "salvando" }));
    iniciar(async () => {
      const r = await salvarCampoLista(viagemId, l.codigo, l.ordem, campo, valor);
      setEstado((e) => ({ ...e, [chave]: r.ok ? "ok" : "erro" }));
      if (!r.ok) setDados((ds) => ds.map((d) => (d.codigo === l.codigo && d.ordem === l.ordem ? { ...d, [campo]: antes } : d)));
    });
  }

  const cel = (l: LinhaLista, campo: CampoLista, extra = "") => {
    const chave = `${l.codigo}-${l.ordem}-${campo}`;
    const st = estado[chave];
    return (
      <input
        key={`${chave}-${String(l[campo as keyof LinhaLista] ?? "")}`}
        defaultValue={String(l[campo as keyof LinhaLista] ?? "")}
        onBlur={(e) => salvar(l, campo, e.currentTarget.value)}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        aria-label={`${campo} de ${l.nome}`}
        className={`w-full rounded border bg-transparent px-1 py-0.5 outline-none focus:border-primaria focus:bg-white print:border-0 print:p-0 ${st === "erro" ? "border-red-500" : st === "ok" ? "border-emerald-400" : "border-transparent hover:border-slate-300"} ${extra}`}
      />
    );
  };

  let n = 0;
  let pontoAtual = "";
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3 print:hidden">
        <label className="flex items-center gap-2 text-sm text-slate-700">
          Organizar por
          <select className="campo w-auto py-1.5" value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
            <option value="embarque">Ponto de embarque e reserva</option>
            <option value="assento">Assento</option>
            <option value="nome">Nome (A-Z)</option>
          </select>
        </label>
        <span className="text-xs text-slate-500">Clique numa célula para editar (assento, observação, nome, documentos, telefone, embarque). Salva sozinho ao sair do campo; nome, documentos e telefone também corrigem a reserva.</span>
        {repetidos.size ? <span className="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">Assento repetido: {[...repetidos].join(", ")}</span> : null}
      </div>

      <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full min-w-[1150px] border-collapse text-left text-xs print:min-w-0 print:text-[8.5pt]">
        <thead>
          <tr className="bg-slate-100 text-slate-700 print:bg-white">
            {["Nº", "Assento", "Nome completo", "CPF", "RG", "Nascimento", "Idade", "Telefone", "Embarque", "Observação", "✓"].map((h) => (
              <th key={h} className="border border-slate-300 px-1.5 py-1 font-semibold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lista.map((l) => {
            n++;
            const ponto = l.embarqueGrupo || "Sem ponto de embarque";
            const cabecalho = ordem === "embarque" && ponto !== pontoAtual;
            if (cabecalho) pontoAtual = ponto;
            const qtdPonto = cabecalho ? dados.filter((d) => (d.embarqueGrupo || "Sem ponto de embarque") === ponto).length : 0;
            const seatRuim = repetidos.has(l.assento.trim().toUpperCase());
            return [
              cabecalho ? (
                <tr key={`p-${ponto}`} className="break-inside-avoid">
                  <td colSpan={11} className="border border-slate-300 bg-slate-200 px-1.5 py-1 text-[12px] font-bold text-slate-900 print:bg-slate-100">{ponto} · {qtdPonto} passageiro{qtdPonto === 1 ? "" : "s"}</td>
                </tr>
              ) : null,
              <tr key={`${l.codigo}-${l.ordem}`} className={`break-inside-avoid ${ordem === "embarque" && l.contratante ? "border-t-2 border-t-slate-400" : ""}`}>
                <td className="border border-slate-300 px-1.5 py-0.5 text-center text-slate-500">{n}</td>
                <td className={`w-14 border border-slate-300 px-0.5 ${seatRuim ? "bg-red-50" : ""}`}>{cel(l, "assento", "text-center font-semibold")}</td>
                <td className="min-w-[210px] border border-slate-300 px-0.5">
                  <div className="flex items-center gap-1">
                    {ordem === "embarque" && !l.contratante ? <span className="pl-2 text-slate-400" aria-hidden>↳</span> : null}
                    <div className={`flex-1 ${l.contratante ? "font-semibold" : ""}`}>{cel(l, "nome")}</div>
                  </div>
                  <div className="px-1 text-[10px] text-slate-500">
                    {l.contratante ? `contratante${l.tamanhoGrupo > 1 ? ` · grupo de ${l.tamanhoGrupo}` : ""}` : `com ${l.nomeContratante.split(/\s+/)[0] ?? ""}`}
                    {l.menor ? <b className="ml-1 text-orange-700">· {l.menor}</b> : null}
                    <span className="ml-1">· {l.codigo}</span>
                  </div>
                </td>
                <td className="min-w-[112px] border border-slate-300 px-0.5">{cel(l, "cpf")}</td>
                <td className="min-w-[96px] border border-slate-300 px-0.5">{cel(l, "rg")}</td>
                <td className="min-w-[90px] border border-slate-300 px-0.5">{cel(l, "nascimento")}</td>
                <td className="w-10 border border-slate-300 px-1.5 text-center">{l.idade ?? ""}</td>
                <td className="min-w-[112px] border border-slate-300 px-0.5">{cel(l, "telefone")}</td>
                <td className="min-w-[150px] border border-slate-300 px-0.5">{cel(l, "embarque")}</td>
                <td className="min-w-[150px] border border-slate-300 px-0.5">{cel(l, "obs")}</td>
                <td className="w-8 border border-slate-300 text-center"><span className="inline-block size-3.5 border border-slate-500" aria-label="embarcou" /></td>
              </tr>,
            ];
          })}
        </tbody>
      </table>
      </div>
    </>
  );
}
