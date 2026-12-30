import type { Metadata } from "next";
import Link from "@/components/link";
import clsx from "clsx";
import { MessageCircle } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { etapasEmUso, listarEtapas, listarNegociacoes, NOME_ORIGEM } from "@/lib/funil";
import { Paginacao, paginar } from "@/components/paginacao";
import { corSegura } from "@/lib/marca";
import { formatarData, tempoRelativo } from "@/lib/formato";
import { linkWhatsApp, mensagemLead } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Leads" };

type Filtro = "abertos" | "todos" | `${number}`;

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  await exigirModulo("leads");
  const params = await searchParams;
  const etapas = await listarEtapas();

  const bruto = typeof params.etapa === "string" ? params.etapa : "abertos";
  const filtro: Filtro =
    bruto === "todos" ? "todos" : etapas.some((e) => String(e.id) === bruto) ? (bruto as Filtro) : "abertos";

  const todas = await listarNegociacoes();
  const contagem = new Map<number, number>();
  todas.forEach((n) => contagem.set(n.etapa_id, (contagem.get(n.etapa_id) ?? 0) + 1));
  const abertas = new Set(etapas.filter((e) => e.tipo === "aberta").map((e) => e.id));
  const totalAbertos = todas.filter((n) => abertas.has(n.etapa_id)).length;
  const doFiltro = filtro === "todos" ? todas : todas.filter((n) => (filtro === "abertos" ? abertas.has(n.etapa_id) : n.etapa_id === Number(filtro)));
  const { itens: leads, ...pg } = paginar(doFiltro, params.pag, 40);
  const etapaPorId = new Map(etapas.map((e) => [e.id, e]));

  const abas: { valor: string; rotulo: string; qtd: number }[] = [
    { valor: "abertos", rotulo: "Em aberto", qtd: totalAbertos },
    ...etapasEmUso(etapas, contagem.keys()).map((e) => ({ valor: String(e.id), rotulo: e.nome, qtd: contagem.get(e.id) ?? 0 })),
    { valor: "todos", rotulo: "Todos", qtd: todas.length },
  ];

  return (
    <>
      <CabecalhoPagina
        titulo="Leads"
        descricao="Pedidos de orçamento, clientes antigos e acompanhantes de viagens viram leads automaticamente, já com responsável definido."
      />

      <nav aria-label="Filtrar por etapa" className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
        {abas.map((a) => (
          <Link
            key={a.valor}
            href={a.valor === "abertos" ? "/leads" : `/leads?etapa=${a.valor}`}
            aria-current={filtro === a.valor ? "page" : undefined}
            className={clsx(
              "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition",
              filtro === a.valor ? "bg-primaria text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50",
            )}
          >
            {a.rotulo}
            <span className={clsx("text-xs", filtro === a.valor ? "text-white/80" : "text-slate-400")}>{a.qtd}</span>
          </Link>
        ))}
      </nav>

      <div className="cartao overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Cliente</th>
                <th className="px-5 py-3 font-semibold">Interesse</th>
                <th className="px-5 py-3 font-semibold">Origem</th>
                <th className="px-5 py-3 font-semibold">Etapa</th>
                <th className="px-5 py-3 font-semibold">Responsável</th>
                <th className="px-5 py-3 font-semibold">Entrou</th>
                <th className="px-5 py-3"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leads.map((n) => {
                const etapa = etapaPorId.get(n.etapa_id);
                const wa = linkWhatsApp(n.cliente?.telefone, mensagemLead({ nome: n.cliente?.nome, destino: n.destino, origem: n.origem }));
                return (
                  <tr key={n.id} className="align-top hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{n.cliente?.nome ?? "—"}</p>
                      <p className="text-xs text-slate-500">
                        {[n.cliente?.telefone, n.cliente?.cidade].filter(Boolean).join(" · ") || "sem telefone"}
                      </p>
                    </td>
                    <td className="max-w-xs px-5 py-3">
                      <p className="text-slate-700">{n.titulo}</p>
                      {n.mensagem ? <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{n.mensagem}</p> : null}
                    </td>
                    <td className="px-5 py-3 text-slate-600">{NOME_ORIGEM[n.origem] ?? n.origem}</td>
                    <td className="px-5 py-3">
                      {etapa ? (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                          <span className="size-2 rounded-full" style={{ background: corSegura(etapa.cor, "#64748B") }} aria-hidden />
                          {etapa.nome}
                        </span>
                      ) : "—"}
                    </td>
                    <td className="px-5 py-3 text-slate-600">{n.responsavel?.nome ?? "Sem responsável"}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-slate-500" title={formatarData(n.criado_em)}>
                      {tempoRelativo(n.criado_em)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {wa ? (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
                        >
                          <MessageCircle className="size-3.5" aria-hidden /> WhatsApp
                        </a>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {leads.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-slate-400">Nenhum lead nesta etapa.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
      <Paginacao {...pg} mostrados={leads.length} href={(n) => `/leads?${new URLSearchParams({ ...(filtro === "abertos" ? {} : { etapa: filtro }), pag: String(n) })}`} />
    </>
  );
}
