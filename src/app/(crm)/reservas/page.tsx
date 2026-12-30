import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "@/components/link";
import clsx from "clsx";
import { Baby, Bus, Store, ChevronRight, CircleDollarSign, FileCheck2, FileSpreadsheet, MessageCircle, Search, Users } from "lucide-react";
import { bateBusca } from "@/lib/busca";
import { ParcelaRecebida } from "./parcela-recebida";
import { hojeSP } from "@/lib/pagamentos";
import { createAdminClient } from "@/lib/supabase/admin";
import { MenoresReserva, SeloMenor } from "@/components/menores-reserva";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { getModulo } from "@/lib/permissoes";
import { Paginacao, paginar } from "@/components/paginacao";
import { SeloAniversario } from "@/components/selo-aniversario";
import { agruparViagens, COR_ABA, corStatus, listarReservas, SEM_VAGA, STATUS_RESERVA, textoPrazoQuitar, type Reserva } from "@/lib/reservas";
import { formatarData, formatarMoeda } from "@/lib/formato";
import { primeiroNome } from "@/lib/whatsapp";
import { StatusReservaSelect } from "./status-reserva";
import { AcoesPagamento } from "./acoes-pagamento";
import { ComprovantesDaReserva } from "./excluir-comprovante";
import { BotaoResolvido } from "./cobranca";
import { destinatario, linkCobrarVencida, linkEnviarContrato, linksCobranca, linksPagoNaLoja, linkWa } from "@/lib/mensagens-reserva";

export const metadata: Metadata = { title: getModulo("reservas").titulo };

const PLANILHA = "https://docs.google.com/spreadsheets/d/1gNH19fqqjSq7GwhJHXmd6I3t8VlwVL8pQ99JjrkZ0dk/edit";

/** Botões "Cobrar restante" e "Cobrar valor inteiro" (WhatsApp com o Pix copia e cola do valor). */
function propsCobranca(r: Reserva) {
  const cob = linksCobranca(r.status, r.contratante, r.quitarAteData ? new Date(r.quitarAteData) : null, String(r.contratante.dados?._crm_k ?? ""), r.passageiros);
  return {
    cobrarRestante: cob.restante,
    rotuloRestante: cob.restante ? formatarMoeda(r.restante) : "",
    // sem sinal e ainda no prazo: valor inteiro; vencida já tem "Cobrar no WhatsApp"
    cobrarTotal: r.status === "Aguardando sinal" ? cob.total : "",
    cobrarSinal: r.status === "Aguardando sinal" ? cob.sinal : "",
    pagoNaLoja: r.naLoja ? linksPagoNaLoja(r.status, r.passageiros) : undefined,
    rotuloSinal: r.status === "Aguardando sinal" && cob.sinal ? formatarMoeda(r.total / 2) : "",
    rotuloTotal: r.status === "Aguardando sinal" && cob.total ? formatarMoeda(r.total) : "",
  };
}

/** Reservas excluídas ("perdida") que batem com a busca: explica por que a reserva não aparece mais. */
async function excluidasQueBatem(q: string) {
  const admin = createAdminClient();
  if (!admin) return [];
  const { data } = await admin.from("reservas_excluidas").select("codigo, excluida_em, por, resumo").order("excluida_em", { ascending: false }).limit(500);
  return (data ?? [])
    .map((e) => ({ codigo: String(e.codigo), em: String(e.excluida_em ?? ""), por: String(e.por ?? ""), ...((e.resumo ?? {}) as { nome?: string; destino?: string; data?: string; passageiros?: string[] }) }))
    .filter((e) => bateBusca(q, { nomes: [e.nome, ...(e.passageiros ?? [])], codigos: [e.codigo] }))
    .slice(0, 10);
}

/** A mesma reserva aparece em até 3 quadros: as mensagens (com o Pix copia e cola) são montadas uma vez só por página. */
function montarPropsAcoes(r: Reserva) {
  return {
    codigo: r.codigo,
    status: r.status,
    decidir: r.decidir,
    decidirTexto: r.decidirTexto,
    enviarContrato: linkEnviarContrato(r.status, r.passageiros),
    contratoEnviadoEm: r.contratoEnviadoEm,
    cobradoEm: r.cobradoEm,
    cobrarVencida: linkCobrarVencida(r.status, r.passageiros),
    ...propsCobranca(r),
  };
}

export default async function ReservasPage({ searchParams }: PageProps<"/reservas">) {
  const perfil = await exigirModulo("reservas");
  const podeMudar = perfil.papel !== "vendedor";
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const [todas, excluidas] = await Promise.all([listarReservas(), q ? excluidasQueBatem(q) : []]);
  const viagens = agruparViagens(todas);
  const prontos = new Map<string, ReturnType<typeof montarPropsAcoes>>();
  const propsAcoes = (r: Reserva) => {
    let p = prontos.get(r.codigo);
    if (!p) prontos.set(r.codigo, (p = montarPropsAcoes(r)));
    return p;
  };

  const viagemSel = typeof params.viagem === "string" ? params.viagem : "";
  const statusSel = typeof params.status === "string" && (STATUS_RESERVA as readonly string[]).includes(params.status) ? params.status : "";
  const soMenores = params.menores === "1";
  // aba de menores: só os que viajam como acompanhantes, junto do contratante responsável
  // (menor viajando sozinho com autorização é tratado como reserva normal, com tudo indo para o responsável)
  const comAcompanhantes = (r: Reserva) => r.menores.some((m) => !m.ehContratante);
  const achou = (r: Reserva) =>
    bateBusca(q, {
      codigos: [r.codigo],
      nomes: r.passageiros.flatMap((p) => [p.nome, p.dados?.Nome, p.dados?.["Responsável (nome)"]]),
      cpfs: r.passageiros.flatMap((p) => [p.dados?.CPF, p.dados?.["Responsável (CPF)"]]),
      telefones: r.passageiros.flatMap((p) => [p.telefone, p.dados?.Telefone, p.dados?.["Responsável (telefone)"]]),
    });
  // a busca procura em todas as reservas, sem olhar os outros filtros
  const lista = q ? todas.filter(achou) : todas.filter(
    (r) => (!viagemSel || r.viagemId === viagemSel) && (!statusSel || r.status === statusSel) && (!soMenores || comAcompanhantes(r)),
  );
  const { itens: naPagina, ...pg } = paginar(lista, params.pag, 12);
  const ativas = todas.filter((r) => !SEM_VAGA.includes(r.status));
  // com uma situação escolhida, os quadros de cima ficam fechados para a lista aparecer logo
  const filtrando = !!statusSel || soMenores;
  const resolver = todas
    .filter((r) => (r.status === "Prazo vencido" || r.status === "Aguardando sinal" || r.decidir === "gestor") && (!viagemSel || r.viagemId === viagemSel))
    .sort((a, b) => Number(b.decidir === "gestor") - Number(a.decidir === "gestor") || (a.status === b.status ? 0 : a.status === "Prazo vencido" ? -1 : 1));
  // as mais urgentes primeiro; o resto abre no botão (desenhar todas de uma vez pesa no servidor)
  const resolverVisiveis = params.pendentes === "todas" ? resolver : resolver.slice(0, 8);
  // cobradas pelo botão e ainda na mesma situação: a mais antiga primeiro
  const cobradas = todas
    .filter((r) => r.aResolver && (!viagemSel || r.viagemId === viagemSel))
    .sort((a, b) => (a.cobranca?.em ?? "").localeCompare(b.cobranca?.em ?? ""));
  const alertas = ativas.filter((r) => r.leituraTom === "alerta");
  const aQuitar = todas.filter((r) => r.status === "Sinal pago" && r.restante > 0).sort((a, b) => (a.diasParaQuitar ?? 9999) - (b.diasParaQuitar ?? 9999));
  const hoje = hojeSP();
  const aReceber = todas.filter((r) => r.pagamentos?.proxima && r.status !== "Cancelada").sort((a, b) => a.pagamentos!.proxima!.vence.localeCompare(b.pagamentos!.proxima!.vence));
  const atrasadas = aReceber.reduce((t, r) => t + r.pagamentos!.atrasadas, 0);
  const aQuitarVisiveis = params.quitar === "todas" ? aQuitar : aQuitar.slice(0, 8);
  const menoresAtivos = ativas.flatMap((r) => r.menores);
  const menoresPendentes = menoresAtivos.filter((m) => m.situacao === "pendente").length;
  const menoresAEntregar = menoresAtivos.filter((m) => m.situacao === "pronta" && !m.entregue).length;

  const link = (q: { viagem?: string; status?: string; menores?: boolean }) => {
    const p = new URLSearchParams();
    if (q.viagem) p.set("viagem", q.viagem);
    if (q.status) p.set("status", q.status);
    if (q.menores ?? soMenores) p.set("menores", "1");
    const s = p.toString();
    // vai direto para a lista filtrada (não volta para o topo da página)
    return `${s ? `/reservas?${s}` : "/reservas"}#lista`;
  };

  return (
    <>
      <CabecalhoPagina
        titulo="Reservas e viagens"
        descricao="Tudo o que entra pelo site chega aqui na hora. Mude o status direto na lista: a planilha (cópia de segurança) recebe a mudança sozinha e prepara a confirmação para o cliente. Os comprovantes (foto ou PDF) são lidos sozinhos e o valor é conferido com o sinal/total."
        acoes={
          <>
          <Link href="/reservas/nova" className="botao-primario" title="Cadastro da reserva feito pela equipe na loja física">
            <Store className="size-4" aria-hidden /> Nova reserva na loja
          </Link>
          <a href={PLANILHA} target="_blank" rel="noopener noreferrer" className="botao-secundario">
            <FileSpreadsheet className="size-4" aria-hidden /> Abrir a planilha
          </a>
          </>
        }
      />

      <form role="search" action="/reservas" className="cartao mb-6 flex flex-wrap items-center gap-2 p-4">
        <label className="relative min-w-0 flex-1 basis-64">
          <span className="sr-only">Buscar reserva</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input key={q} type="search" name="q" defaultValue={q} autoComplete="off" placeholder="Código, CPF, telefone ou nome" className="campo pl-9" />
        </label>
        <button className="botao-primario">Buscar</button>
        {q ? <Link href="/reservas" className="botao-secundario">Limpar</Link> : null}
      </form>

      {q && excluidas.length ? (
        <section className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" aria-label="Reservas excluídas">
          <p className="font-semibold">Encontrei em reservas excluídas (sem vaga na viagem):</p>
          <ul className="mt-1 space-y-1">
            {excluidas.map((e) => <li key={e.codigo}><b>{e.codigo}</b> · {e.nome} · {e.destino} {e.data} · excluída em {formatarData(e.em)}{e.por ? ` por ${primeiroNome(e.por)}` : ""}</li>)}
          </ul>
          <p className="mt-2">Se a pessoa ainda vai viajar e não aparece abaixo com outra reserva, procure o cartão dela no <Link href="/funil" className="font-semibold underline">Funil</Link> e toque em &quot;Refazer reserva&quot;.</p>
        </section>
      ) : null}

      {q ? null : <>
      <section className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6" aria-label="Resumo">
        {[
          { t: "Reservas ativas", v: ativas.length, n: `${todas.length} no total` },
          { t: "Passageiros", v: ativas.reduce((s, r) => s + r.lugares, 0), n: "sem canceladas, vencidas e crianças de colo" },
          { t: "Aguardando sinal", v: todas.filter((r) => r.status === "Aguardando sinal").length, n: "precisam pagar para garantir a vaga" },
          {
            t: "Falta quitar",
            v: aQuitar.length,
            n: aQuitar.length ? `${formatarMoeda(aQuitar.reduce((s, r) => s + r.restante, 0))} a receber · ${aQuitar.filter((r) => r.diasParaQuitar !== null && r.diasParaQuitar <= 7).length} em até 7 dias` : "nenhum restante pendente",
          },
          { t: "Comprovante com alerta", v: alertas.length, n: alertas.length ? alertas.map((r) => primeiroNome(r.contratante.nome)).join(", ") : "todos os valores lidos conferem" },
          {
            t: "Menores de idade",
            v: menoresAtivos.length,
            n: !menoresAtivos.length ? "nenhum nas reservas ativas" : [menoresPendentes ? `${menoresPendentes} com autorização pendente` : null, menoresAEntregar ? `${menoresAEntregar} a entregar no embarque` : null].filter(Boolean).join(" · ") || "todas as autorizações entregues",
            href: link({ viagem: viagemSel, status: statusSel, menores: true }),
          },
        ].map((k) => (
          <div key={k.t} className="cartao relative p-5">
            {"href" in k && k.href && k.v ? <Link href={k.href} className="absolute inset-0 rounded-2xl" aria-label="Ver reservas com menores" /> : null}
            <p className="text-sm font-medium text-slate-500">{k.t}</p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{k.v}</p>
            <p className="mt-1 text-xs text-slate-400">{k.n}</p>
          </div>
        ))}
      </section>

      <div id="filtros" className="sticky top-0 z-20 mb-6 space-y-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
      <nav aria-label="Filtrar por situação" className="flex gap-1.5 overflow-x-auto pb-1">
        {["", ...STATUS_RESERVA].map((s) => (
          <Link
            key={s || "todas"}
            href={link({ viagem: viagemSel, status: s })}
            aria-current={statusSel === s ? "page" : undefined}
            className={clsx(
              "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition",
              statusSel === s ? COR_ABA[s].ativa : COR_ABA[s].inativa,
            )}
          >
            {s ? <span className={clsx("size-2 rounded-full", statusSel === s ? "bg-white" : COR_ABA[s].ponto)} aria-hidden /> : null}
            {s || "Todas"}
            <span className={clsx("text-xs font-semibold", statusSel === s ? "text-white/85" : "opacity-70")}>
              {(s ? todas.filter((r) => r.status === s) : todas).filter((r) => (!viagemSel || r.viagemId === viagemSel) && (!soMenores || comAcompanhantes(r))).length}
            </span>
          </Link>
        ))}
        <a
          href="#a-resolver"
          className={clsx(
            "ml-1 inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition",
            cobradas.length ? "bg-violet-600 text-white hover:bg-violet-700" : "bg-violet-50 text-violet-800 ring-1 ring-violet-200",
          )}
        >
          <MessageCircle className="size-4" aria-hidden /> A resolver
          <span className={clsx("text-xs font-semibold", cobradas.length ? "text-white/85" : "text-violet-600")}>{cobradas.length}</span>
        </a>
        <Link
          href={link({ viagem: viagemSel, status: statusSel, menores: !soMenores })}
          aria-pressed={soMenores}
          className={clsx(
            "ml-1 inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition",
            soMenores ? "bg-orange-600 text-white" : "bg-orange-50 text-orange-800 ring-1 ring-orange-200 hover:bg-orange-100",
          )}
        >
          <Baby className="size-4" aria-hidden /> Menores com responsável
          <span className={clsx("text-xs", soMenores ? "text-white/80" : "text-orange-600")}>
            {todas.filter((r) => comAcompanhantes(r) && (!viagemSel || r.viagemId === viagemSel) && (!statusSel || r.status === statusSel)).length}
          </span>
        </Link>
      </nav>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="text-slate-400">Ir para:</span>
          <a href="#a-resolver" className="font-semibold text-violet-700 hover:underline">A resolver ({cobradas.length})</a>
          {resolver.length ? <a href="#resolver" className="font-semibold text-amber-700 hover:underline">Pagamentos pendentes ({resolver.length})</a> : null}
          {aQuitar.length ? <a href="#quitar" className="font-semibold text-sky-700 hover:underline">Prazo para quitar ({aQuitar.length})</a> : null}
          <a href="#viagens" className="font-semibold text-slate-600 hover:underline">Viagens ({viagens.length})</a>
          <a href="#lista" className="font-semibold text-primaria hover:underline">Lista ({lista.length})</a>
          {viagemSel ? (
            <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-primaria/10 px-2.5 py-0.5 font-medium text-primaria">
              Viagem: {viagens.find((v) => v.id === viagemSel)?.destino ?? viagemSel}
              <Link href={link({ status: statusSel })} className="font-bold hover:underline" aria-label="Tirar o filtro de viagem">×</Link>
            </span>
          ) : null}
        </div>
      </div>

      <details id="a-resolver" open className="cartao group mb-6 scroll-mt-36 border-l-4 border-l-violet-500 p-5" aria-label="A resolver: clientes cobrados">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-slate-600">
          <ChevronRight className="size-4 transition group-open:rotate-90" aria-hidden />
          <MessageCircle className="size-4 text-violet-600" aria-hidden /> A resolver
          <span className="font-normal normal-case text-slate-400">· {cobradas.length} {cobradas.length === 1 ? "cliente cobrado" : "clientes cobrados"}{viagemSel ? " nesta viagem" : ""}</span>
        </summary>
        <p className="mb-3 mt-0.5 text-xs text-slate-400">
          Quem você cobrou pelo botão (restante, valor inteiro ou vencida) e ainda não pagou. Sai daqui sozinho quando o comprovante é lido e a situação muda (sinal pago ou pago), ou quando você toca em &quot;Resolvido&quot;.
        </p>
        {cobradas.length ? (
          <ul className="grid gap-3 lg:grid-cols-2">
            {cobradas.map((r) => {
              const cb = r.cobranca!;
              const dias = Math.floor((Date.parse(new Date().toISOString()) - Date.parse(cb.em)) / 86_400_000);
              return (
                <li key={r.codigo} className="rounded-xl bg-violet-50/40 p-3 ring-1 ring-violet-200">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{r.contratante.nome}</p>
                      <p className="text-xs text-slate-500">
                        <Link href={`/reservas/${r.codigo}`} className="font-medium text-primaria hover:underline">{r.codigo}</Link> · {r.destino} {r.dataViagem}
                      </p>
                    </div>
                    <span className={`selo ${corStatus(r.status)}`}>{r.status}</span>
                  </div>
                  <p className="mt-1.5 text-xs text-violet-900">
                    <b>{cb.tipo === "restante" ? `Cobrado o restante (${formatarMoeda(r.restante)})` : cb.tipo === "total" ? `Cobrado o valor inteiro (${formatarMoeda(r.total)})` : cb.tipo === "sinal" ? `Cobrado o sinal (${formatarMoeda(r.total / 2)})` : "Cobrada a reserva vencida"}</b>
                    {" "}· {dias <= 0 ? "hoje" : dias === 1 ? "ontem" : `há ${dias} dias`} ({formatarData(cb.em)}){cb.por ? ` por ${primeiroNome(cb.por)}` : ""}
                  </p>
                  {r.comprovanteLeitura ? (
                    <p className={clsx("mt-1.5 rounded-md px-2 py-1 text-xs", r.leituraTom === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800")}>Comprovante lido: {r.comprovanteLeitura}</p>
                  ) : null}
                  <div className="mt-1.5"><LinksComprovante r={r} pode={podeMudar} /></div>
                  <AcoesPagamento podeMudar={podeMudar} {...propsAcoes(r)} />
                  <div className="mt-2"><BotaoResolvido codigo={r.codigo} /></div>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-sm text-slate-400">Ninguém cobrado esperando pagamento. Use &quot;Cobrar restante&quot; ou &quot;Cobrar valor inteiro&quot; nas reservas abaixo.</p>}
      </details>

      {resolver.length ? (
        <details id="resolver" open={!filtrando} className="cartao group mb-6 scroll-mt-36 border-l-4 border-l-amber-400 p-5" aria-label="Pagamentos pendentes">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-slate-600">
            <ChevronRight className="size-4 transition group-open:rotate-90" aria-hidden />
            <CircleDollarSign className="size-4 text-amber-600" aria-hidden /> Pagamentos pendentes
            <span className="font-normal normal-case text-slate-400">· {resolver.length} {resolver.length === 1 ? "reserva" : "reservas"}{viagemSel ? " nesta viagem" : ""}</span>
          </summary>
          <p className="mb-3 mt-0.5 text-xs text-slate-400">
            Prazo vencido, aguardando sinal e comprovantes para você decidir. Ao anexar (aqui ou o cliente pelo site), o valor é lido: se for o sinal ou a viagem toda, a situação muda sozinha. Se não bater, a reserva fica em andamento e você escolhe: pago, novo prazo ou perdida.
          </p>
          <ul className="grid gap-3 lg:grid-cols-2">
            {resolverVisiveis.map((r) => (
              <li key={r.codigo} className={clsx("rounded-xl p-3 ring-1", r.status === "Prazo vencido" ? "bg-red-50/40 ring-red-200" : "bg-amber-50/40 ring-amber-200")}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{r.contratante.nome}</p>
                    <p className="text-xs text-slate-500">
                      <Link href={`/reservas/${r.codigo}`} className="font-medium text-primaria hover:underline">{r.codigo}</Link> · {r.destino} {r.dataViagem} · {formatarMoeda(r.total)}
                    </p>
                    <SeloAniversario descontos={r.aniversariantes} className="mt-1" />
                  </div>
                  <span className={`selo ${corStatus(r.status)}`}>{r.status}</span>
                </div>
                {r.comprovanteLeitura ? (
                  <p className={clsx("mt-1.5 rounded-md px-2 py-1 text-xs", r.leituraTom === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800")}>Comprovante lido: {r.comprovanteLeitura}</p>
                ) : null}
                <div className="mt-1.5 flex flex-wrap gap-x-3"><LinksComprovante r={r} vazio pode={podeMudar} /></div>
                <AcoesPagamento podeMudar={podeMudar} {...propsAcoes(r)} />
              </li>
            ))}
          </ul>
          {resolverVisiveis.length < resolver.length ? (
            <Link href={`${link({ viagem: viagemSel, status: statusSel }).split("#")[0]}${viagemSel || statusSel || soMenores ? "&" : "?"}pendentes=todas#resolver`} className="botao-secundario mt-3">
              Ver todas as {resolver.length} pendentes
            </Link>
          ) : null}
        </details>
      ) : null}

      {aQuitar.length ? (
        <details id="quitar" open={!filtrando} className="cartao group mb-6 scroll-mt-36 border-l-4 border-l-sky-500 p-5" aria-labelledby="t-quitar">
          <summary id="t-quitar" className="mb-1 flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-slate-600">
            <ChevronRight className="size-4 transition group-open:rotate-90" aria-hidden /> Prazo para terminar de pagar
            <span className="font-normal normal-case text-slate-400">· {aQuitar.length} · {formatarMoeda(aQuitar.reduce((t, r) => t + r.restante, 0))} a receber</span>
          </summary>
          <p className="mb-3 text-xs text-slate-400">Reservas com o sinal pago, da que vence primeiro. Quem não quitar até a data fica com prazo vencido para você decidir.</p>
          <ul className="divide-y divide-slate-100">
            {aQuitarVisiveis.map((r) => {
              const pz = textoPrazoQuitar(r.diasParaQuitar);
              return (
                <li key={r.codigo} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-sm">
                  <Link href={`/reservas/${r.codigo}`} className="min-w-0 font-medium text-slate-900 hover:text-primaria hover:underline">
                    {r.contratante.nome} <span className="font-normal text-slate-500">· {r.destino} {r.dataViagem}</span>
                  </Link>
                  <span className="flex items-center gap-3">
                    <span className="font-semibold text-slate-800">{formatarMoeda(r.restante)}</span>
                    <span className={`text-xs font-semibold ${pz.cor}`}>{pz.texto}{r.quitarAteData ? ` · até ${formatarData(r.quitarAteData)}` : ""}</span>
                  </span>
                  <div className="flex w-full flex-wrap items-center gap-x-3"><LinksComprovante r={r} pode={podeMudar} /></div>
                  <div className="-mt-1 w-full"><AcoesPagamento podeMudar={podeMudar} {...propsAcoes(r)} /></div>
                </li>
              );
            })}
          </ul>
          {aQuitarVisiveis.length < aQuitar.length ? (
            <Link href={`${link({ viagem: viagemSel, status: statusSel }).split("#")[0]}${viagemSel || statusSel || soMenores ? "&" : "?"}quitar=todas#quitar`} className="botao-secundario mt-3">
              Ver todas as {aQuitar.length}
            </Link>
          ) : null}
        </details>
      ) : null}

      {aReceber.length ? (
        <details id="parcelas" open={!filtrando} className="cartao group mb-6 scroll-mt-36 border-l-4 border-l-violet-500 p-5" aria-labelledby="t-parcelas">
          <summary id="t-parcelas" className="mb-1 flex cursor-pointer list-none flex-wrap items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-slate-600">
            <ChevronRight className="size-4 transition group-open:rotate-90" aria-hidden /> Parcelas do cartão a receber
            <span className="font-normal normal-case text-slate-400">· {aReceber.length} · {formatarMoeda(aReceber.reduce((t, r) => t + r.pagamentos!.aEntrar, 0))} vai entrar</span>
            {atrasadas ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold normal-case text-red-800">{atrasadas} em atraso</span> : null}
          </summary>
          <p className="mb-3 text-xs text-slate-400">A próxima parcela de cada reserva, da que vence primeiro. Quando cair na conta, toque em &quot;Recebi&quot;.</p>
          <ul className="divide-y divide-slate-100">
            {aReceber.slice(0, params.parcelas === "todas" ? undefined : 10).map((r) => {
              const p = r.pagamentos!.proxima!;
              const atrasada = p.vence < hoje;
              return (
                <li key={r.codigo} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <Link href={`/reservas/${r.codigo}`} className="font-medium text-slate-900 hover:text-primaria hover:underline">{r.contratante.nome} <span className="font-normal text-slate-500">· {r.destino} {r.dataViagem}</span></Link>
                    <p className="text-xs text-slate-600">{p.n}ª de {p.de} · <b>{formatarMoeda(p.valor)}</b> · <span className={atrasada ? "font-semibold text-red-700" : ""}>{atrasada ? "atrasada, era" : "prevista"} {formatarData(p.vence)}</span></p>
                    <p className="text-xs text-slate-400">Entrou {formatarMoeda(r.pagamentos!.entrou)} de {formatarMoeda(r.total)}</p>
                  </div>
                  {podeMudar ? <ParcelaRecebida key={`${p.pagamento}-${p.n}`} codigo={r.codigo} pagamento={p.pagamento} n={p.n} recebida={false} /> : null}
                </li>
              );
            })}
          </ul>
          {aReceber.length > 10 && params.parcelas !== "todas" ? <Link href="/reservas?parcelas=todas#parcelas" className="botao-secundario mt-3">Ver todas as {aReceber.length}</Link> : null}
        </details>
      ) : null}

      <details id="viagens" open className="group mb-6 scroll-mt-36">
      <summary className="mb-3 flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-slate-500">
        <ChevronRight className="size-4 transition group-open:rotate-90" aria-hidden /> Próximas viagens <span className="font-normal normal-case text-slate-400">· toque numa viagem para ver só as reservas dela</span>
      </summary>
      {(() => {
        // viagem escolhida: quem está confirmado (sinal pago ou pago), por ponto de embarque
        const v = viagens.find((x) => x.id === viagemSel);
        if (!v) return null;
        const aguardando = v.reservas.filter((r) => r.status === "Aguardando sinal").flatMap((r) => r.passageiros.filter((p) => p.status !== "Cancelada").map((p) => ({ r, p })));
        const nomeDe = (p: Reserva["contratante"]) => String(p.dados?.Nome ?? p.nome ?? "").trim();
        const embDe = (p: Reserva["contratante"]) => String(p.dados?.Embarque ?? p.embarque ?? "").trim() || "Sem ponto de embarque";
        // por ponto de embarque do contratante; dentro, cada reserva junta (contratante e acompanhantes)
        const reservasConf = v.reservas.filter((r) => r.status === "Pago" || r.status === "Sinal pago");
        const coloConf = reservasConf.reduce((s, r) => s + r.deColo, 0);
        const porEmbarque = new Map<string, Reserva[]>();
        for (const r of reservasConf) porEmbarque.set(embDe(r.contratante), [...(porEmbarque.get(embDe(r.contratante)) ?? []), r]);
        const ordemPax = (r: Reserva) => [...r.passageiros].filter((p) => p.status !== "Cancelada").sort((a, b) => Number(/^Contratante/.test(b.tipo ?? "")) - Number(/^Contratante/.test(a.tipo ?? "")) || a.ordem - b.ordem);
        return (
          <section id="confirmados" className="cartao mb-4 scroll-mt-36 border-l-4 border-l-primaria p-5" aria-label={`Confirmados em ${v.destino}`}>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900">
                Confirmados · {v.destino} <span className="font-normal text-slate-500">{v.data}</span>
              </h3>
              <span className="text-sm text-slate-500">
                <strong className="text-slate-900">{v.confirmados}</strong> {v.confirmados === 1 ? "pessoa confirmada" : "pessoas confirmadas"}{coloConf ? ` + ${coloConf} de colo` : ""}
                {v.aguardando ? <> · <strong className="text-amber-700">{v.aguardando}</strong> aguardando sinal</> : null}
              </span>
            </div>
            {reservasConf.length ? (
              <div className="grid gap-4 md:grid-cols-2">
                {[...porEmbarque.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([emb, rs]) => (
                  <div key={emb}>
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">🚌 {emb} · {rs.reduce((t, r) => t + r.lugares, 0)} pessoas · {rs.length} reserva{rs.length === 1 ? "" : "s"}</p>
                    <ul className="space-y-2">
                      {[...rs].sort((a, b) => nomeDe(a.contratante).localeCompare(nomeDe(b.contratante))).map((r) => {
                        const ps = ordemPax(r);
                        return (
                          <li key={r.codigo} className="overflow-hidden rounded-xl ring-1 ring-slate-200">
                            <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-50/70 px-3 py-2">
                              <span className="min-w-0 text-sm">
                                <span className="font-semibold text-slate-900">{nomeDe(r.contratante)}</span>
                                <span className="ml-1.5 rounded bg-primaria px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">Contratante</span>
                                {ps.length > 1 ? <span className="ml-1.5 text-xs text-slate-500">+ {ps.length - 1} acompanhante{ps.length > 2 ? "s" : ""}</span> : null}
                              </span>
                              <span className="flex items-center gap-2 text-xs">
                                <Link href={`/reservas/${r.codigo}`} className="font-medium text-primaria hover:underline">{r.codigo}</Link>
                                <span className={clsx("selo", r.status === "Pago" || r.restante <= 0 ? "bg-emerald-100 text-emerald-800" : "bg-sky-100 text-sky-800")}>
                                  {r.status === "Pago" || r.restante <= 0 ? "Pago" : `Falta ${formatarMoeda(r.restante)}`}
                                </span>
                              </span>
                            </div>
                            {ps.length > 1 ? (
                              <ol className="divide-y divide-slate-100 bg-white">
                                {ps.filter((p) => !/^Contratante/.test(p.tipo ?? "")).map((p) => (
                                  <li key={p.ordem} className="flex items-center gap-2 px-3 py-1.5 pl-6 text-sm text-slate-700">
                                    <span className="text-slate-400" aria-hidden>↳</span> {nomeDe(p)}
                                    <span className="text-xs text-slate-400">acompanhante</span>
                                    {embDe(p) !== emb && embDe(p) !== "Sem ponto de embarque" ? <span className="text-xs font-semibold text-orange-700">embarca em {embDe(p)}</span> : null}
                                  </li>
                                ))}
                              </ol>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-slate-400">Ninguém confirmado ainda nesta viagem.</p>}
            {aguardando.length ? (
              <p className="mt-3 text-xs text-slate-500">
                <b className="text-amber-700">Aguardando sinal:</b> {aguardando.map(({ p }) => nomeDe(p)).join(", ")}
              </p>
            ) : null}
          </section>
        );
      })()}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {viagens.map((v) => (
          <Link
            key={v.id}
            href={viagemSel === v.id ? link({ status: statusSel }).replace("#lista", "#viagens") : link({ viagem: v.id, status: statusSel }).replace("#lista", "#confirmados")}
            aria-current={viagemSel === v.id ? "true" : undefined}
            className={clsx("cartao block p-4 transition hover:ring-2 hover:ring-primaria/20", viagemSel === v.id && "ring-2 ring-primaria")}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-slate-900">{v.destino}</p>
                <p className="text-sm text-slate-500">{v.data}</p>
              </div>
              <span className="grid size-9 place-items-center rounded-xl bg-primaria/10 text-primaria">
                <Bus className="size-4" aria-hidden />
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
              <span><strong className="text-slate-900">{v.confirmados}</strong> confirmados</span>
              <span><strong className="text-slate-900">{v.aguardando}</strong> aguardando</span>
              {v.deColo ? <span className="text-slate-500">+ {v.deColo} de colo (não conta{v.deColo === 1 ? "" : "m"})</span> : null}
              <span>{formatarMoeda(v.receita)} garantidos</span>
              {(() => {
                const n = v.reservas.filter((r) => !SEM_VAGA.includes(r.status)).reduce((s, r) => s + r.menores.length, 0);
                return n ? <span className="inline-flex items-center gap-1 font-medium text-orange-700"><Baby className="size-3.5" aria-hidden /> {n} menor{n === 1 ? "" : "es"}</span> : null;
              })()}
            </div>
            {/* quem falta pagar: dar sinal, quitar o restante, prazo vencido */}
            <div className="mt-3 grid grid-cols-3 gap-1.5 text-center text-xs" aria-label="Situação do pagamento">
              <div className={clsx("rounded-lg px-1.5 py-1.5", v.faltaSinal.pessoas ? "bg-amber-50 text-amber-900 ring-1 ring-amber-200" : "bg-slate-50 text-slate-400")}>
                <p className="text-base font-bold leading-tight">{v.faltaSinal.pessoas}</p>
                <p className="leading-tight">falta{v.faltaSinal.pessoas === 1 ? "" : "m"} dar sinal</p>
                {v.faltaSinal.reservas ? <p className="mt-0.5 text-[10px] opacity-75">{v.faltaSinal.reservas} reserva{v.faltaSinal.reservas === 1 ? "" : "s"}</p> : null}
              </div>
              <div className={clsx("rounded-lg px-1.5 py-1.5", v.faltaQuitar.pessoas ? "bg-sky-50 text-sky-900 ring-1 ring-sky-200" : "bg-slate-50 text-slate-400")}>
                <p className="text-base font-bold leading-tight">{v.faltaQuitar.pessoas}</p>
                <p className="leading-tight">falta{v.faltaQuitar.pessoas === 1 ? "" : "m"} quitar</p>
                {v.faltaQuitar.reservas ? <p className="mt-0.5 text-[10px] opacity-75">{formatarMoeda(v.faltaQuitar.valor)}</p> : null}
              </div>
              <div className={clsx("rounded-lg px-1.5 py-1.5", v.pagos ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200" : "bg-slate-50 text-slate-400")}>
                <p className="text-base font-bold leading-tight">{v.pagos}</p>
                <p className="leading-tight">pago{v.pagos === 1 ? "" : "s"}</p>
              </div>
            </div>
            {v.aReceber > 0 || v.vencidos.pessoas ? (
              <p className="mt-2 flex flex-wrap gap-x-3 text-xs text-slate-500">
                {v.aReceber > 0 ? <span>Falta receber <strong className="text-slate-800">{formatarMoeda(v.aReceber)}</strong></span> : null}
                {v.vencidos.pessoas ? <span className="font-medium text-red-700">{v.vencidos.pessoas} com prazo vencido</span> : null}
              </p>
            ) : null}
          </Link>
        ))}
        {viagens.length === 0 ? <p className="text-sm text-slate-400">Nenhuma viagem com reserva ainda.</p> : null}
      </div>
      </details>

      </>}

      <h2 id="lista" className="mb-3 flex scroll-mt-36 items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-600">
        <span className={clsx("h-4 w-1.5 rounded-full", COR_ABA[statusSel]?.ponto ?? "bg-primaria")} aria-hidden />
        {q ? <span className="normal-case">Resultado para “{q}”</span> : <>Reservas{statusSel ? ` · ${statusSel}` : ""}{soMenores ? " · menores com o responsável" : ""}{viagemSel ? ` · ${viagens.find((v) => v.id === viagemSel)?.destino ?? ""}` : ""}</>}
        <span className="font-normal normal-case text-slate-400">({lista.length})</span>
      </h2>


      {soMenores && !q ? (
        <div className="grid gap-4">
          {naPagina.map((r) => {
            const c = r.contratante;
            const para = destinatario(c);
            const menores = r.menores.filter((m) => !m.ehContratante);
            const wa = para.tel ? linkWa(para.tel, `Olá, ${primeiroNome(para.nome)}! Aqui é da Bora Ali Excursões, sobre a reserva ${r.codigo} para ${r.destino} (${r.dataViagem}).`) : null;
            return (
              <section key={r.codigo} className={clsx("cartao border-l-4 p-4", COR_ABA[r.status]?.borda ?? "border-l-slate-200")} aria-label={`Reserva ${r.codigo}`}>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Contratante responsável</p>
                    <p className="font-semibold text-slate-900">{c.nome}</p>
                    <p className="text-xs text-slate-500">
                      <Link href={`/reservas/${r.codigo}`} className="font-medium text-primaria hover:underline">{r.codigo}</Link> · {r.destino} {r.dataViagem} · {menores.length} menor{menores.length === 1 ? "" : "es"} com ele(a)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`selo ${corStatus(r.status)}`}>{r.status}</span>
                    {wa ? (
                      <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                        <MessageCircle className="size-3.5" aria-hidden /> WhatsApp
                      </a>
                    ) : null}
                  </div>
                </div>
                <MenoresReserva menores={menores} codigo={r.codigo} destino={r.destino} />
              </section>
            );
          })}
          {lista.length === 0 ? <p className="cartao px-5 py-12 text-center text-slate-400">Nenhum menor acompanhante com esse filtro.</p> : null}
        </div>
      ) : q && !lista.length ? (
        <p className="cartao px-5 py-10 text-center text-sm text-slate-500">Nenhuma reserva encontrada. Tente só o primeiro nome, o CPF ou os últimos números do telefone; a reserva também pode estar no nome de outra pessoa.</p>
      ) : (
      <div className="cartao overflow-hidden">
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Reserva</th>
                <th className="px-5 py-3 font-semibold">Viagem</th>
                <th className="px-5 py-3 font-semibold">Passageiros</th>
                <th className="px-5 py-3 font-semibold">Situação</th>
                <th className="px-5 py-3 font-semibold">Pagamento</th>
                <th className="px-5 py-3 font-semibold">O que fazer</th>
                <th className="px-5 py-3"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {naPagina.map((r) => {
                const c = r.contratante;
                const para = destinatario(c);
                const wa = para.tel ? linkWa(para.tel, `Olá, ${primeiroNome(para.nome)}! Aqui é da Bora Ali Excursões, sobre a ${para.menor ? `reserva de ${primeiroNome(para.menor)}` : "sua reserva"} ${r.codigo} para ${r.destino} (${r.dataViagem}).`) : null;
                const tudoCerto = /Tudo certo/.test(r.oQueFazer);
                return (
                  <Fragment key={r.codigo}>
                  <tr className={clsx("border-l-4 align-top hover:bg-slate-50/60", COR_ABA[r.status]?.borda ?? "border-l-slate-200", r.menores.length && "border-b-0")}>
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">{c.nome}</p>
                      {r.menores.some((m) => m.ehContratante) ? <SeloMenor idade={r.menores.find((m) => m.ehContratante)!.idadeNaViagem} meses={r.menores.find((m) => m.ehContratante)!.mesesNaViagem} className="mt-0.5" /> : null}
                      {para.menor ? <p className="mt-0.5 text-xs text-orange-800">Responsável: <b>{para.nome}</b> · contrato e mensagens vão para ele(a)</p> : null}
                      <p className="text-xs text-slate-500"><Link href={`/reservas/${r.codigo}`} className="font-medium text-primaria hover:underline">{r.codigo} · abrir reserva</Link> · {formatarData(r.recebidoEm)}{r.naLoja ? <span className="ml-1 rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800">Loja</span> : <span className="ml-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">Site</span>}</p>
                      {c.cliente_id ? (
                        <Link href={`/clientes/${c.cliente_id}`} className="text-xs font-medium text-primaria hover:underline">Ficha do cliente</Link>
                      ) : null}
                    </td>
                    <td className="px-5 py-3">
                      <p className="text-slate-800">{r.destino}</p>
                      <p className="text-xs text-slate-500">{r.dataViagem}{c.embarque ? ` · ${c.embarque}` : ""}</p>
                    </td>
                    <td className="px-5 py-3">
                      <p className="flex items-center gap-1.5 text-slate-800"><Users className="size-3.5 text-slate-400" aria-hidden /> {r.lugares}{r.deColo ? <span className="text-xs text-slate-500">+ {r.deColo} de colo</span> : null}</p>
                      {r.passageiros.length > 1 ? (
                        <ul className="mt-0.5 max-w-[16rem] space-y-0.5 text-xs text-slate-500">
                          {r.passageiros.slice(1).map((p) => {
                            const m = r.menores.find((x) => x.nome === p.nome);
                            return <li key={p.ordem} className="flex flex-wrap items-center gap-1">{p.nome}{m ? <SeloMenor idade={m.idadeNaViagem} meses={m.mesesNaViagem} className="text-[10px]" /> : null}</li>;
                          })}
                        </ul>
                      ) : null}
                    </td>
                    <td className="px-5 py-3">{podeMudar ? <StatusReservaSelect key={r.codigo} codigo={r.codigo} status={r.status} cor={corStatus(r.status)} /> : <span className={`selo ${corStatus(r.status)}`}>{r.status}</span>}
                      {r.rotuloPagamento ? <p className="mt-1 text-[11px] font-semibold text-emerald-700">{r.rotuloPagamento}</p> : null}</td>
                    <td className="px-5 py-3">
                      <p className="text-slate-800">{formatarMoeda(r.total)}</p>
                      <SeloAniversario descontos={r.aniversariantes} className="my-0.5" />
                      <p className="text-xs text-slate-500">
                        {[c.pagamento, r.status === "Aguardando sinal" || SEM_VAGA.includes(r.status) || r.status === "Sinal pago" ? null : /Valor total/.test(r.pagarAgora) ? (r.pagamentos ? null : "vai pagar tudo") : r.quitarAte].filter(Boolean).join(" · ")}
                      </p>
                      {r.pagamentos ? (
                        <p className={clsx("mt-0.5 text-xs font-semibold", r.pagamentos.atrasadas ? "text-red-700" : r.pagamentos.aEntrar ? "text-sky-700" : "text-emerald-700")}>
                          Entrou {formatarMoeda(r.pagamentos.entrou)}{r.pagamentos.aEntrar ? ` · vai entrar ${formatarMoeda(r.pagamentos.aEntrar)}` : ""}{r.pagamentos.parcelas ? ` (${r.pagamentos.recebidas} de ${r.pagamentos.parcelas} parcelas)` : ""}{r.pagamentos.atrasadas ? ` · ${r.pagamentos.atrasadas} em atraso` : ""}
                        </p>
                      ) : null}
                      {r.status === "Sinal pago" && r.restante > 0 ? (() => {
                        const pz = textoPrazoQuitar(r.diasParaQuitar);
                        return <p className={`mt-0.5 text-xs font-semibold ${pz.cor}`}>Falta {formatarMoeda(r.restante)} · {pz.texto}{r.quitarAteData ? ` (até ${formatarData(r.quitarAteData)})` : ""}</p>;
                      })() : null}
                    </td>
                    <td className="max-w-xs px-5 py-3">
                      {r.oQueFazer ? (
                        <p className={clsx("text-xs font-semibold", tudoCerto ? "text-emerald-700" : SEM_VAGA.includes(r.status) ? "text-slate-500" : "text-amber-800")}>{r.oQueFazer}</p>
                      ) : <span className="text-xs text-slate-400">—</span>}
                      <p className="mt-0.5 text-xs text-slate-500">{[r.contrato && `Contrato: ${r.contrato}`, r.pixConferido ? "Pix conferido ✓" : null].filter(Boolean).join(" · ")}</p>
                      {r.comprovanteLeitura ? (
                        <p className={clsx("mt-1 rounded-md px-2 py-1 text-xs", r.leituraTom === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800")}>
                          Comprovante lido: {r.comprovanteLeitura}
                        </p>
                      ) : null}
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                        <LinksComprovante r={r} pode={podeMudar} />
                        {r.contratoUrl ? (
                          <a href={r.contratoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primaria hover:underline">
                            <FileCheck2 className="size-3.5" aria-hidden /> Contrato assinado
                          </a>
                        ) : null}
                      </div>
                      <AcoesPagamento podeMudar={podeMudar} {...propsAcoes(r)} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      {wa ? (
                        <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100">
                          <MessageCircle className="size-3.5" aria-hidden /> WhatsApp
                        </a>
                      ) : null}
                    </td>
                  </tr>
                  {r.menores.length ? (
                    <tr className="bg-orange-50/20">
                      <td colSpan={7} className="px-5 pb-4 pt-0">
                        <MenoresReserva menores={r.menores} codigo={r.codigo} destino={r.destino} />
                      </td>
                    </tr>
                  ) : null}
                  </Fragment>
                );
              })}
              {lista.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-12 text-center text-slate-500">Nenhuma reserva com esse filtro.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
      )}
      <Paginacao {...pg} mostrados={naPagina.length} href={(n) => { if (q) return `/reservas?q=${encodeURIComponent(q)}&pag=${n}#lista`; const [u, ancora] = link({ viagem: viagemSel, status: statusSel }).split("#"); return `${u}${u.includes("?") ? "&" : "?"}pag=${n}#${ancora}`; }} />
    </>
  );
}

function LinksComprovante({ r, vazio, pode }: { r: Reserva; vazio?: boolean; pode: boolean }) {
  if (!r.comprovantesLista.length && !r.comprovanteUrl) return vazio ? <span className="text-xs text-slate-400">Sem comprovante ainda.</span> : null;
  return <ComprovantesDaReserva codigo={r.codigo} status={r.status} itens={r.comprovantesLista} driveUrl={r.comprovanteUrl} pode={pode} />;
}
