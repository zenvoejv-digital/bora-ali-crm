"use client";

import { useMemo, useState, useTransition } from "react";
import { X } from "lucide-react";
import { diagnosticoCpf } from "@/lib/cpf";
import { arrumarCampoLista, ocupaBanco, resumoBancos } from "@/lib/embarque";
import { BotaoImprimir } from "./imprimir";
import type { ViagemPreco } from "@/lib/preco-passageiro";
import { AdicionarPassageiro, TirarPassageiro } from "./adicionar";
import { GruposWhatsApp } from "./grupos-whatsapp";
import { MapaBancos } from "./mapa-bancos";
import { salvarCampoLista, type CampoLista } from "./actions";

export type LinhaLista = {
  codigo: string; ordem: number; contratante: boolean; nomeContratante: string; embarqueGrupo: string;
  nome: string; cpf: string; nascimento: string; telefone: string; embarque: string;
  assento: string; colo: boolean; adicionado: boolean; status: string; menor: string;
};

type Ordem = "embarque" | "assento" | "nome";

/** Lista de passageiros editável: clique numa célula, digite e saia do campo para salvar. Na impressão vira uma tabela simples. */
export function ListaPassageiros({ viagemId, destino, linhas, bancos, viagem, gestao }: { viagemId: string; destino: string; linhas: LinhaLista[]; bancos: number | null; viagem: ViagemPreco; gestao: boolean }) {
  const [dados, setDados] = useState(linhas);
  const [ordem, setOrdem] = useState<Ordem>("embarque");
  const [estado, setEstado] = useState<Record<string, "salvando" | "ok" | "erro">>({});
  const [erro, setErro] = useState("");
  const [, iniciar] = useTransition();

  const lista = useMemo(() => {
    const l = [...dados];
    if (ordem === "assento") {
      const num = (s: string) => (/^\d+/.test(s) ? Number(/^\d+/.exec(s)![0]) : Number.MAX_SAFE_INTEGER);
      l.sort((a, b) => num(a.assento) - num(b.assento) || a.assento.localeCompare(b.assento) || a.nome.localeCompare(b.nome));
    } else if (ordem === "nome") l.sort((a, b) => a.nome.localeCompare(b.nome));
    return l;
  }, [dados, ordem]);

  const resumo = useMemo(() => resumoBancos(dados, bancos), [dados, bancos]);
  const repetidos = useMemo(() => new Set(resumo.repetidos), [resumo]);

  function salvar(l: LinhaLista, campo: CampoLista, digitado: string) {
    const valor = arrumarCampoLista(campo, digitado);
    const antes = String(l[campo as keyof LinhaLista] ?? "");
    if (valor === antes.trim()) return;
    setErro("");
    const chave = `${l.codigo}-${l.ordem}-${campo}`;
    setDados((ds) => ds.map((d) => (d.codigo === l.codigo && d.ordem === l.ordem ? { ...d, [campo]: valor } : d)));
    setEstado((e) => ({ ...e, [chave]: "salvando" }));
    iniciar(async () => {
      const r = await salvarCampoLista(viagemId, l.codigo, l.ordem, campo, valor).catch(() => ({ ok: false, mensagem: "Sem conexão. Tente de novo." }));
      setEstado((e) => ({ ...e, [chave]: r.ok ? "ok" : "erro" }));
      if (!r.ok) setErro(`${l.nome}: ${r.mensagem ?? "não foi possível salvar."}`);
      if (!r.ok) setDados((ds) => ds.map((d) => (d.codigo === l.codigo && d.ordem === l.ordem ? { ...d, [campo]: antes } : d)));
    });
  }

  const cel = (l: LinhaLista, campo: CampoLista, extra = "") => {
    const chave = `${l.codigo}-${l.ordem}-${campo}`;
    const st = estado[chave];
    const texto = String(l[campo as keyof LinhaLista] ?? "");
    return (
      <>
      {/* no papel vai o texto inteiro, quebrando linha; o campo cortaria nomes compridos */}
      <span className={`hidden break-words print:block ${campo === "assento" ? "text-center font-semibold" : ""}`}>{texto}</span>
      <input
        key={`${chave}-${String(l[campo as keyof LinhaLista] ?? "")}`}
        defaultValue={String(l[campo as keyof LinhaLista] ?? "")}
        onBlur={(e) => salvar(l, campo, e.currentTarget.value)}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        aria-label={`${campo} de ${l.nome}`}
        className={`w-full rounded border bg-transparent px-1 py-0.5 outline-none focus:border-primaria focus:bg-white print:hidden ${st === "erro" ? "border-red-500" : st === "ok" ? "border-emerald-400" : extra.includes("border-") ? "" : "border-transparent hover:border-slate-300"} ${extra}`}
      />
      </>
    );
  };

  const bordaVisivel = (l: LinhaLista, campo: CampoLista) => (["ok", "erro"].includes(estado[`${l.codigo}-${l.ordem}-${campo}`] ?? "") ? "" : "border-slate-300");

  /** Coloca o passageiro no banco; se já tiver alguém ali, os dois trocam de lugar. */
  function sentar(l: LinhaLista, banco: string) {
    const quem = dados.find((d) => d !== l && d.assento === banco);
    if (quem) salvar(quem, "assento", l.assento);
    salvar(l, "assento", banco);
  }

  /** CPF: borda visível e um X para apagar */
  const celCpf = (l: LinhaLista) => {
    const aviso = diagnosticoCpf(l.cpf);
    return (
      <>
        <div className="flex items-center gap-0.5">
          {cel(l, "cpf", bordaVisivel(l, "cpf"))}
          {l.cpf ? (
            <button
              type="button"
              onClick={() => { if (window.confirm(`Apagar o CPF de ${l.nome}?`)) salvar(l, "cpf", ""); }}
              title="Apagar o CPF"
              aria-label={`Apagar o CPF de ${l.nome}`}
              className="shrink-0 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 print:hidden"
            >
              <X className="size-3" aria-hidden />
            </button>
          ) : null}
        </div>
        {aviso.estado === "invalido" || aviso.estado === "incompleto" ? <p className="px-1 text-[10px] text-amber-700 print:hidden" title={aviso.mensagem}>CPF não confere</p> : null}
      </>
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
        <span className="text-xs text-slate-500">Clique numa célula para editar (assento, nome, CPF, nascimento, telefone, embarque). Salva sozinho ao sair do campo; nome, CPF e telefone também corrigem a reserva. Criança de colo fica marcada na lista, mas não entra na contagem: deixe o assento vazio ou escreva COLO.</span>
        {erro ? <span role="alert" className="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">{erro}</span> : null}
        <BotaoImprimir salvando={Object.values(estado).includes("salvando")} />
        {repetidos.size ? <span className="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">Assento repetido: {[...repetidos].join(", ")}</span> : null}
      </div>

      {gestao && dados.length ? <AdicionarPassageiro viagemId={viagemId} viagem={viagem} linhas={dados} /> : null}

      {dados.length ? <GruposWhatsApp destino={destino} dataIda={viagem.dataIda ?? ""} linhas={dados} /> : null}

      <MapaBancos bancos={bancos} passageiros={dados} resumo={resumo} sentar={sentar} liberar={(l) => salvar(l, "assento", "")} />

      <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full min-w-[860px] border-collapse text-left text-xs print:w-[99.5%] print:min-w-0 print:text-[9pt] print:leading-tight">
        <thead>
          <tr className="bg-slate-100 text-slate-700 print:bg-white">
            {["Nº", "Assento", "Nome completo", "CPF", "Nascimento", "Telefone", "Embarque", "✓"].map((h) => (
              <th key={h} className={`${h === "Embarque" && ordem === "embarque" ? "print:hidden " : ""}border border-slate-300 px-1.5 py-1 font-semibold print:px-1`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lista.map((l) => {
            const conta = ocupaBanco(l);
            if (conta) n++;
            const grupo = dados.filter((d) => d.codigo === l.codigo);
            const grupoConta = grupo.filter(ocupaBanco).length;
            const ponto = l.embarqueGrupo || "Sem ponto de embarque";
            const cabecalho = ordem === "embarque" && ponto !== pontoAtual;
            if (cabecalho) pontoAtual = ponto;
            const doPonto = cabecalho ? dados.filter((d) => (d.embarqueGrupo || "Sem ponto de embarque") === ponto) : [];
            const qtdPonto = doPonto.filter(ocupaBanco).length;
            const coloPonto = doPonto.length - qtdPonto;
            const seatRuim = repetidos.has(l.assento.trim().toUpperCase());
            return [
              cabecalho ? (
                <tr key={`p-${ponto}`} className="break-inside-avoid">
                  <td colSpan={8} className="border border-slate-300 bg-slate-200 px-1.5 py-1 text-[12px] font-bold text-slate-900 print:bg-slate-100">{ponto} · {qtdPonto} passageiro{qtdPonto === 1 ? "" : "s"}{coloPonto ? ` + ${coloPonto} de colo` : ""}</td>
                </tr>
              ) : null,
              <tr key={`${l.codigo}-${l.ordem}`} className={`break-inside-avoid ${conta ? "" : "bg-sky-50 "}${ordem === "embarque" && l.contratante ? "border-t-2 border-t-slate-400" : ""}`}>
                <td className="border border-slate-300 px-1.5 py-0.5 text-center text-slate-500">{conta ? n : <b className="text-[10px] text-sky-800 print:text-[8pt]">colo</b>}</td>
                <td className={`w-14 border border-slate-300 px-0.5 ${seatRuim ? "bg-red-50" : ""}`}>{cel(l, "assento", `text-center font-semibold ${bordaVisivel(l, "assento")}`)}</td>
                <td className="min-w-[210px] print:min-w-0 border border-slate-300 px-0.5">
                  <div className="flex items-center gap-1">
                    {ordem === "embarque" && !l.contratante ? <span className="pl-2 text-slate-400" aria-hidden>↳</span> : null}
                    <div className={`flex-1 ${l.contratante ? "font-semibold" : ""}`}>{cel(l, "nome")}</div>
                  </div>
                  <div className="px-1 text-[10px] text-slate-500">
                    {l.contratante ? `contratante${grupo.length > 1 ? ` · grupo de ${grupoConta}${grupo.length > grupoConta ? ` + ${grupo.length - grupoConta} de colo` : ""}` : ""}` : `com ${l.nomeContratante.split(/\s+/)[0] ?? ""}`}
                    {!conta ? <b className="ml-1 rounded border border-sky-700 px-1 text-sky-800">CRIANÇA DE COLO</b> : null}
                    {l.menor ? <b className="ml-1 text-orange-700">· {l.menor}</b> : null}
                    <span className="ml-1">· {l.codigo}</span>
                    {gestao && l.adicionado ? <TirarPassageiro codigo={l.codigo} ordem={l.ordem} nome={l.nome} /> : null}
                    {ordem === "embarque" && l.embarque && l.embarque !== l.embarqueGrupo ? <b className="ml-1 hidden print:inline">· embarca em {l.embarque}</b> : null}
                  </div>
                </td>
                <td className="min-w-[130px] print:min-w-0 whitespace-nowrap border border-slate-300 px-0.5">{celCpf(l)}</td>
                <td className="min-w-[90px] print:min-w-0 whitespace-nowrap border border-slate-300 px-0.5">{cel(l, "nascimento")}</td>
                <td className="min-w-[112px] print:min-w-0 whitespace-nowrap border border-slate-300 px-0.5">{cel(l, "telefone")}</td>
                <td className={`min-w-[150px] border border-slate-300 px-0.5 print:min-w-0 ${ordem === "embarque" ? "print:hidden" : ""}`}>{cel(l, "embarque")}</td>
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
