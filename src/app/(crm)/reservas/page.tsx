import type { Metadata } from "next";
import Link from "next/link";
import clsx from "clsx";
import { Bus, FileCheck2, FileSpreadsheet, MessageCircle, Receipt, Users } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { getModulo } from "@/lib/permissoes";
import { agruparViagens, corStatus, listarReservas, SEM_VAGA, STATUS_RESERVA } from "@/lib/reservas";
import { formatarData, formatarMoeda } from "@/lib/formato";
import { linkWhatsApp, primeiroNome } from "@/lib/whatsapp";

export const metadata: Metadata = { title: getModulo("reservas").titulo };

const PLANILHA = "https://docs.google.com/spreadsheets/d/1gNH19fqqjSq7GwhJHXmd6I3t8VlwVL8pQ99JjrkZ0dk/edit";

export default async function ReservasPage({ searchParams }: PageProps<"/reservas">) {
  await exigirModulo("reservas");
  const params = await searchParams;
  const todas = await listarReservas();
  const viagens = agruparViagens(todas);

  const viagemSel = typeof params.viagem === "string" ? params.viagem : "";
  const statusSel = typeof params.status === "string" && (STATUS_RESERVA as readonly string[]).includes(params.status) ? params.status : "";
  const lista = todas.filter((r) => (!viagemSel || r.viagemId === viagemSel) && (!statusSel || r.status === statusSel));
  const ativas = todas.filter((r) => !SEM_VAGA.includes(r.status));
  const pendentes = ativas.filter((r) => r.oQueFazer && !/Tudo certo/.test(r.oQueFazer)).length;
  const alertas = ativas.filter((r) => r.leituraTom === "alerta");

  const link = (q: { viagem?: string; status?: string }) => {
    const p = new URLSearchParams();
    if (q.viagem) p.set("viagem", q.viagem);
    if (q.status) p.set("status", q.status);
    const s = p.toString();
    return s ? `/reservas?${s}` : "/reservas";
  };

  return (
    <>
      <CabecalhoPagina
        titulo="Reservas e viagens"
        descricao="Tudo o que entra pelo site, copiado da planilha a cada 10 minutos. Os comprovantes (foto ou PDF) são lidos sozinhos e o valor é conferido com o sinal/total. Para mudar uma reserva, use a planilha: a mudança aparece aqui em seguida."
        acoes={
          <a href={PLANILHA} target="_blank" rel="noopener noreferrer" className="botao-secundario">
            <FileSpreadsheet className="size-4" aria-hidden /> Abrir a planilha
          </a>
        }
      />

      <section className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumo">
        {[
          { t: "Reservas ativas", v: ativas.length, n: `${todas.length} no total` },
          { t: "Passageiros", v: ativas.reduce((s, r) => s + r.passageiros.length, 0), n: "sem canceladas/vencidas" },
          { t: "Aguardando sinal", v: todas.filter((r) => r.status === "Aguardando sinal").length, n: "precisam pagar para garantir a vaga" },
          { t: "Comprovante com alerta", v: alertas.length, n: alertas.length ? alertas.map((r) => primeiroNome(r.contratante.nome)).join(", ") : "todos os valores lidos conferem" },
        ].map((k) => (
          <div key={k.t} className="cartao p-5">
            <p className="text-sm font-medium text-slate-500">{k.t}</p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{k.v}</p>
            <p className="mt-1 text-xs text-slate-400">{k.n}</p>
          </div>
        ))}
      </section>

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Próximas viagens</h2>
      <div className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {viagens.map((v) => (
          <Link
            key={v.id}
            href={viagemSel === v.id ? link({ status: statusSel }) : link({ viagem: v.id, status: statusSel })}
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
              <span>{formatarMoeda(v.receita)} garantidos</span>
            </div>
          </Link>
        ))}
        {viagens.length === 0 ? <p className="text-sm text-slate-400">Nenhuma viagem com reserva ainda.</p> : null}
      </div>

      <nav aria-label="Filtrar por situação" className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
        {["", ...STATUS_RESERVA].map((s) => (
          <Link
            key={s || "todas"}
            href={link({ viagem: viagemSel, status: s })}
            aria-current={statusSel === s ? "page" : undefined}
            className={clsx(
              "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition",
              statusSel === s ? "bg-primaria text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50",
            )}
          >
            {s || "Todas"}
            <span className={clsx("text-xs", statusSel === s ? "text-white/80" : "text-slate-400")}>
              {(s ? todas.filter((r) => r.status === s) : todas).filter((r) => !viagemSel || r.viagemId === viagemSel).length}
            </span>
          </Link>
        ))}
      </nav>

      <div className="cartao overflow-hidden">
        <div className="overflow-x-auto">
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
              {lista.map((r) => {
                const c = r.contratante;
                const wa = linkWhatsApp(c.telefone, `Olá, ${primeiroNome(c.nome)}! Aqui é da Bora Ali Excursões, sobre a sua reserva ${r.codigo} para ${r.destino} (${r.dataViagem}).`);
                const tudoCerto = /Tudo certo/.test(r.oQueFazer);
                return (
                  <tr key={r.codigo} className="align-top hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">{c.nome}</p>
                      <p className="text-xs text-slate-500">{r.codigo} · {formatarData(r.recebidoEm)}</p>
                      {c.cliente_id ? (
                        <Link href={`/clientes/${c.cliente_id}`} className="text-xs font-medium text-primaria hover:underline">Ficha do cliente</Link>
                      ) : null}
                    </td>
                    <td className="px-5 py-3">
                      <p className="text-slate-800">{r.destino}</p>
                      <p className="text-xs text-slate-500">{r.dataViagem}{c.embarque ? ` · ${c.embarque}` : ""}</p>
                    </td>
                    <td className="px-5 py-3">
                      <p className="flex items-center gap-1.5 text-slate-800"><Users className="size-3.5 text-slate-400" aria-hidden /> {r.passageiros.length}</p>
                      {r.passageiros.length > 1 ? (
                        <p className="mt-0.5 max-w-[14rem] text-xs text-slate-500">{r.passageiros.slice(1).map((p) => p.nome).join(", ")}</p>
                      ) : null}
                    </td>
                    <td className="px-5 py-3"><span className={`selo ${corStatus(r.status)}`}>{r.status}</span></td>
                    <td className="px-5 py-3">
                      <p className="text-slate-800">{formatarMoeda(r.total)}</p>
                      <p className="text-xs text-slate-500">
                        {[c.pagamento, r.status === "Aguardando sinal" || SEM_VAGA.includes(r.status) ? null : /Valor total/.test(r.pagarAgora) ? "vai pagar tudo" : r.quitarAte && !/Quitado/i.test(r.quitarAte) ? `quitar até ${r.quitarAte}` : r.quitarAte].filter(Boolean).join(" · ")}
                      </p>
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
                        {r.comprovanteUrl ? (
                          <a href={r.comprovanteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primaria hover:underline">
                            <Receipt className="size-3.5" aria-hidden /> Comprovante
                          </a>
                        ) : null}
                        {r.contratoUrl ? (
                          <a href={r.contratoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primaria hover:underline">
                            <FileCheck2 className="size-3.5" aria-hidden /> Contrato assinado
                          </a>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {wa ? (
                        <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100">
                          <MessageCircle className="size-3.5" aria-hidden /> WhatsApp
                        </a>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {lista.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-12 text-center text-slate-400">Nenhuma reserva com esse filtro.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
