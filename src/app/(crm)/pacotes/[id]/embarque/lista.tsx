"use client";

import { useMemo, useState, useTransition } from "react";
import { X } from "lucide-react";
import { diagnosticoCpf } from "@/lib/cpf";
import { arrumarCampoLista, ocupaBanco, resumoBancos } from "@/lib/embarque";
import { BotaoImprimir } from "./imprimir";
import { BotaoExcel } from "./excel";
import type { ViagemPreco } from "@/lib/preco-passageiro";
import { AdicionarPassageiro, TirarPassageiro } from "./adicionar";
import { MapaBancos } from "./mapa-bancos";
import { EditarOnibus } from "./editar-onibus";
import { definirOnibus, mudarDeOnibus } from "./onibus-actions";
import { chavePax, LUGARES_ONIBUS, onibusDeCada, type Lugares, type Onibus } from "@/lib/onibus";
import { Monitores } from "./monitores";
import { marcarMonitor, salvarCampoLista, type CampoLista } from "./actions";

export type LinhaLista = {
  codigo: string; ordem: number; contratante: boolean; nomeContratante: string; embarqueGrupo: string;
  nome: string; rg: string; cpf: string; nascimento: string; telefone: string; embarque: string;
  assento: string; colo: boolean; monitor: boolean; adicionado: boolean; status: string; menor: string;
};

type Ordem = "embarque" | "assento" | "nome";

/** Lista de passageiros editável: clique numa célula, digite e saia do campo para salvar. Na impressão vira uma tabela simples. */
export function ListaPassageiros({ viagemId, destino, linhas, bancos, viagem, gestao, onibusInicial = 1, lugaresIniciais = {} }: { viagemId: string; destino: string; linhas: LinhaLista[]; bancos: number | null; onibusInicial?: Onibus; lugaresIniciais?: Lugares; viagem: ViagemPreco; gestao: boolean }) {
  const [dados, setDados] = useState(linhas);
  const [ordem, setOrdem] = useState<Ordem>("embarque");
  const [estado, setEstado] = useState<Record<string, "salvando" | "ok" | "erro">>({});
  const [erro, setErro] = useState("");
  const [, iniciar] = useTransition();
  const [quantos, setQuantos] = useState<Onibus>(onibusInicial);
  const [lugares, setLugares] = useState<Lugares>(lugaresIniciais);
  const [ver, setVer] = useState<0 | Onibus>(0);
  const [mexendo, iniciarOnibus] = useTransition();

  const lista = useMemo(() => {
    const l = [...dados];
    if (ordem === "assento") {
      const num = (s: string) => (/^\d+/.test(s) ? Number(/^\d+/.exec(s)![0]) : Number.MAX_SAFE_INTEGER);
      l.sort((a, b) => num(a.assento) - num(b.assento) || a.assento.localeCompare(b.assento) || a.nome.localeCompare(b.nome));
    } else if (ordem === "nome") l.sort((a, b) => a.nome.localeCompare(b.nome));
    return l;
  }, [dados, ordem]);

  const dois = quantos === 2;
  const onde = useMemo(() => onibusDeCada(dados, lugares), [dados, lugares]);
  const doOnibus = (l: LinhaLista) => (dois ? onde.get(chavePax(l)) ?? null : null);
  // 1 ônibus: uma lista só. 2 ônibus: quem está sem ônibus primeiro (para resolver), depois um de cada vez.
  const partes: { onibus: Onibus | null; linhas: LinhaLista[]; resumo: ReturnType<typeof resumoBancos> }[] = (dois ? ([null, 1, 2] as const) : ([null] as const))
    .map((o) => {
      const doGrupo = dois ? lista.filter((l) => doOnibus(l) === o) : lista;
      return { onibus: o, linhas: doGrupo, resumo: resumoBancos(doGrupo, dois ? (o ? LUGARES_ONIBUS : null) : bancos) };
    });
  const semOnibus = dois ? partes[0].linhas : [];
  const repetidos = partes.flatMap((p) => (dois && !p.onibus ? [] : p.resumo.repetidos.map((a) => (p.onibus ? `${a} (ônibus ${p.onibus})` : a))));

  function trocarQuantidade(q: Onibus) {
    setErro("");
    iniciarOnibus(async () => {
      const r = await definirOnibus(viagemId, q).catch(() => ({ ok: false as const, mensagem: "Sem conexão. Tente de novo." }));
      if (!r.ok) return setErro(r.mensagem);
      setQuantos(r.quantidade);
      setLugares(r.lugares);
      setVer(0);
    });
  }

  /** Leva estes passageiros para o ônibus. Quem estava só "seguindo a reserva" fica fixo onde está, para não perder o lugar. */
  function mover(quem: LinhaLista[], o: Onibus) {
    const codigos = new Set(quem.map((l) => l.codigo));
    const mudancas: Lugares = {};
    for (const d of dados) {
      const atual = onde.get(chavePax(d));
      if (codigos.has(d.codigo) && atual) mudancas[chavePax(d)] = atual;
    }
    for (const l of quem) mudancas[chavePax(l)] = o;
    const antes = lugares;
    setErro("");
    setLugares({ ...lugares, ...mudancas });
    iniciarOnibus(async () => {
      const r = await mudarDeOnibus(viagemId, mudancas).catch(() => ({ ok: false as const, mensagem: "Sem conexão. Tente de novo." }));
      if (r.ok) return setLugares(r.lugares);
      setErro(`Mudança de ônibus não salva: ${r.mensagem}`);
      setLugares(antes);
    });
  }

  /** O contratante leva a reserva inteira; o acompanhante muda sozinho. */
  const mudarOnibus = (l: LinhaLista, o: Onibus) => mover(l.contratante ? dados.filter((d) => d.codigo === l.codigo) : [l], o);

  /** O monitor vai sozinho, mesmo sendo o contratante. Se o assento dele já tiver dono no outro ônibus, fica sem assento para escolher outro. */
  function mudarMonitor(l: LinhaLista, o: Onibus) {
    if (l.assento && dados.some((d) => d !== l && d.assento === l.assento && onde.get(chavePax(d)) === o)) salvar(l, "assento", "");
    mover([l], o);
  }

  function marcar(l: LinhaLista, monitor: boolean) {
    const trocar = (m: boolean) => setDados((ds) => ds.map((d) => (d.codigo === l.codigo && d.ordem === l.ordem ? { ...d, monitor: m } : d)));
    setErro("");
    trocar(monitor);
    iniciarOnibus(async () => {
      const r = await marcarMonitor(viagemId, l.codigo, l.ordem, monitor).catch(() => ({ ok: false, mensagem: "Sem conexão. Tente de novo." }));
      if (r.ok) return;
      trocar(!monitor);
      setErro(`${l.nome}: ${r.mensagem ?? "não foi possível salvar."}`);
    });
  }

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
    const quem = dados.find((d) => d !== l && d.assento === banco && doOnibus(d) === doOnibus(l));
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

  const colunas = dois ? 9 : 8;
  const naTela = partes.filter((p) => (dois ? (p.onibus ? ver === 0 || ver === p.onibus : p.linhas.length > 0 && ver === 0) : true));
  const salvandoAlgo = mexendo || Object.values(estado).includes("salvando");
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
        {gestao ? (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            Ônibus
            <select className="campo w-auto py-1.5" value={quantos} disabled={mexendo} onChange={(e) => trocarQuantidade(Number(e.target.value) as Onibus)}>
              <option value={1}>1 ônibus (padrão)</option>
              <option value={2}>2 ônibus (46 + 46 lugares)</option>
            </select>
          </label>
        ) : null}
        {mexendo ? <span role="status" className="text-xs text-slate-500">Salvando…</span> : null}
        <span className="text-xs text-slate-500">Clique numa célula para editar (assento, nome, CPF, nascimento, telefone, embarque). Salva sozinho ao sair do campo; nome, CPF e telefone também corrigem a reserva. Criança de colo fica marcada na lista, mas não entra na contagem: deixe o assento vazio ou escreva COLO.</span>
        {erro ? <span role="alert" className="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">{erro}</span> : null}
        <div className="ml-auto flex flex-wrap gap-2">
          {dados.length ? <BotaoExcel salvando={salvandoAlgo} destino={destino} data={viagem.data} grupos={naTela} dois={dois} ver={ver} /> : null}
          <BotaoImprimir salvando={salvandoAlgo} />
        </div>
        {repetidos.length ? <span className="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">Assento repetido: {repetidos.join(", ")}</span> : null}
      </div>

      {gestao && dados.length ? <AdicionarPassageiro viagemId={viagemId} viagem={viagem} linhas={dados} /> : null}

      {dados.length ? <Monitores passageiros={dados} dois={dois} gestao={gestao} onde={onde} ocupado={mexendo} marcar={marcar} mudar={mudarMonitor} /> : null}

      {dois ? (
        <div className="mb-4 space-y-3 print:hidden">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Qual ônibus mostrar">
            {([0, 1, 2] as const).map((o) => {
              const p = partes.find((x) => x.onibus === o);
              return (
                <button key={o} type="button" aria-pressed={ver === o} onClick={() => setVer(o)} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${ver === o ? "bg-primaria text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}>
                  {o === 0 ? "Os dois" : `Ônibus ${o} · ${p?.resumo.precisa ?? 0}/${LUGARES_ONIBUS}`}
                </button>
              );
            })}
          </div>
          {partes.filter((p) => p.onibus && p.resumo.precisa > LUGARES_ONIBUS).map((p) => (
            <p key={p.onibus} role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><b>O ônibus {p.onibus} passou do limite:</b> {p.resumo.precisa} passageiros para {LUGARES_ONIBUS} lugares. Mude {p.resumo.precisa - LUGARES_ONIBUS} para o outro.</p>
          ))}
          <EditarOnibus passageiros={dados} onde={onde} ocupado={mexendo} mover={mover} mudar={mudarOnibus} />
          <p className="text-xs text-slate-500">A impressão sai com um ônibus por folha e o Excel com um ônibus por aba; escolha um deles acima para tirar só ele.</p>
          {semOnibus.length ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <span className="min-w-0 flex-1 basis-56"><b>{semOnibus.length} passageiro{semOnibus.length === 1 ? "" : "s"} sem ônibus.</b> Entraram depois da separação ou não couberam nos 92 lugares.</span>
              {gestao ? <button type="button" disabled={mexendo} onClick={() => trocarQuantidade(2)} className="botao-primario">Colocar nos ônibus</button> : null}
            </div>
          ) : null}
          {bancos != null && bancos !== 2 * LUGARES_ONIBUS ? <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">A viagem está com <b>{bancos} vagas</b> à venda. Separar em 2 ônibus não muda isso: para vender os {2 * LUGARES_ONIBUS} lugares, altere as vagas na página da viagem.</p> : null}
        </div>
      ) : null}

      {naTela.map((parte, iParte) => {
        let n = 0;
        let pontoAtual = "";
        const daqui = parte.linhas;
        const repetidosAqui = new Set(dois && !parte.onibus ? [] : parte.resumo.repetidos);
        return (
      <section key={parte.onibus ?? "todos"} className={dois ? `mb-8 ${iParte ? "print:break-before-page" : ""}` : undefined} aria-label={parte.onibus ? `Ônibus ${parte.onibus}` : undefined}>
      {dois ? (
        <h2 className="mb-2 text-lg font-bold text-slate-900">
          {parte.onibus ? `Ônibus ${parte.onibus}` : "Sem ônibus"}<span className="hidden print:inline"> · {destino} {viagem.data}</span> <span className="text-sm font-medium text-slate-600">· {parte.resumo.precisa}{parte.onibus ? ` de ${LUGARES_ONIBUS} lugares` : ` passageiro${parte.resumo.precisa === 1 ? "" : "s"}`}{parte.resumo.colo ? ` + ${parte.resumo.colo} de colo` : ""}</span>
        </h2>
      ) : null}
      {dois && !parte.onibus ? null : <MapaBancos bancos={dois ? LUGARES_ONIBUS : bancos} passageiros={dois ? daqui : dados} resumo={parte.resumo} sentar={sentar} liberar={(l) => salvar(l, "assento", "")} titulo={parte.onibus ? `Ônibus ${parte.onibus}` : undefined} />}

      <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full min-w-[860px] border-collapse text-left text-xs print:w-[99.5%] print:min-w-0 print:text-[9pt] print:leading-tight">
        <thead>
          <tr className="bg-slate-100 text-slate-700 print:bg-white">
            {["Nº", ...(dois ? ["Ônibus"] : []), "Assento", "Nome completo", "CPF", "Nascimento", "Telefone", "Embarque", "✓"].map((h) => (
              <th key={h} className={`${(h === "Embarque" && ordem === "embarque") || h === "Ônibus" ? "print:hidden " : ""}border border-slate-300 px-1.5 py-1 font-semibold print:px-1`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {daqui.map((l) => {
            const conta = ocupaBanco(l);
            if (conta) n++;
            const grupo = dados.filter((d) => d.codigo === l.codigo);
            const grupoConta = grupo.filter(ocupaBanco).length;
            const ponto = l.embarqueGrupo || "Sem ponto de embarque";
            const cabecalho = ordem === "embarque" && ponto !== pontoAtual;
            if (cabecalho) pontoAtual = ponto;
            const doPonto = cabecalho ? daqui.filter((d) => (d.embarqueGrupo || "Sem ponto de embarque") === ponto) : [];
            const qtdPonto = doPonto.filter(ocupaBanco).length;
            const coloPonto = doPonto.length - qtdPonto;
            const seatRuim = repetidosAqui.has(l.assento.trim().toUpperCase()) || (dois && Number(l.assento) > LUGARES_ONIBUS);
            return [
              cabecalho ? (
                <tr key={`p-${ponto}`} className="break-inside-avoid">
                  <td colSpan={colunas} className="border border-slate-300 bg-slate-200 px-1.5 py-1 text-[12px] font-bold text-slate-900 print:bg-slate-100">{ponto} · {qtdPonto} passageiro{qtdPonto === 1 ? "" : "s"}{coloPonto ? ` + ${coloPonto} de colo` : ""}</td>
                </tr>
              ) : null,
              <tr key={`${l.codigo}-${l.ordem}`} className={`break-inside-avoid ${conta ? "" : "bg-sky-50 "}${ordem === "embarque" && l.contratante ? "border-t-2 border-t-slate-400" : ""}`}>
                <td className="border border-slate-300 px-1.5 py-0.5 text-center text-slate-500">{conta ? n : <b className="text-[10px] text-sky-800 print:text-[8pt]">colo</b>}</td>
                {dois ? (
                  <td className="w-16 border border-slate-300 px-0.5 print:hidden">
                    <select aria-label={`Ônibus de ${l.nome}${l.contratante && grupo.length > 1 ? " e acompanhantes" : ""}`} value={parte.onibus ?? ""} disabled={mexendo} onChange={(e) => mudarOnibus(l, Number(e.target.value) as Onibus)} className="w-full rounded border border-slate-300 bg-white px-1 py-1 text-xs font-semibold">
                      {parte.onibus ? null : <option value="" disabled>—</option>}
                      <option value={1}>1</option>
                      <option value={2}>2</option>
                    </select>
                  </td>
                ) : null}
                <td className={`w-14 border border-slate-300 px-0.5 ${seatRuim ? "bg-red-50" : ""}`}>{cel(l, "assento", `text-center font-semibold ${bordaVisivel(l, "assento")}`)}</td>
                <td className="min-w-[210px] print:min-w-0 border border-slate-300 px-0.5">
                  <div className="flex items-center gap-1">
                    {ordem === "embarque" && !l.contratante ? <span className="pl-2 text-slate-400" aria-hidden>↳</span> : null}
                    <div className={`flex-1 ${l.contratante ? "font-semibold" : ""}`}>{cel(l, "nome")}</div>
                  </div>
                  <div className="px-1 text-[10px] text-slate-500">
                    {l.contratante ? `contratante${grupo.length > 1 ? ` · grupo de ${grupoConta}${grupo.length > grupoConta ? ` + ${grupo.length - grupoConta} de colo` : ""}` : ""}` : `com ${l.nomeContratante.split(/\s+/)[0] ?? ""}`}
                    {l.monitor ? <b className="ml-1 rounded border border-violet-700 px-1 text-violet-800">MONITOR</b> : null}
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
      </section>
        );
      })}
    </>
  );
}
