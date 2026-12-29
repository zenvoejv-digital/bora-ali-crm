import type { Metadata } from "next";
import Link from "@/components/link";
import clsx from "clsx";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { getModulo } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import { listarReservas, SEM_VAGA } from "@/lib/reservas";
import { listarClientes, type Risco, COR_RISCO } from "@/lib/clientes";
import { listarEtapas, NOME_ORIGEM } from "@/lib/funil";
import { formatarMoeda } from "@/lib/formato";
import { formatoData } from "@/lib/intl";

export const metadata: Metadata = { title: getModulo("relatorios").titulo };

const PERIODOS = { "30": 30, "90": 90, "365": 365, tudo: 0 } as const;
type Periodo = keyof typeof PERIODOS;

function Barras({ linhas, formato = (v: number) => String(v) }: { linhas: { rotulo: string; valor: number; extra?: string }[]; formato?: (v: number) => string }) {
  const max = Math.max(1, ...linhas.map((l) => l.valor));
  if (!linhas.length) return <p className="text-sm text-slate-400">Sem dados no período.</p>;
  return (
    <ul className="space-y-2.5">
      {linhas.map((l) => (
        <li key={l.rotulo}>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
            <span className="truncate text-slate-700">{l.rotulo}</span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-900">{formato(l.valor)}{l.extra ? <span className="ml-1 font-normal text-slate-400">{l.extra}</span> : null}</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100">
            <div className="h-2 rounded-full bg-primaria" style={{ width: `${(l.valor / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** ISO de N dias atrás ("" = desde sempre). */
function inicioPeriodo(dias: number): string {
  return dias ? new Date(Date.now() - dias * 86_400_000).toISOString() : "";
}

function somar<K>(itens: K[], chave: (i: K) => string, valor: (i: K) => number) {
  const m = new Map<string, number>();
  for (const i of itens) m.set(chave(i), (m.get(chave(i)) ?? 0) + valor(i));
  return [...m.entries()].map(([rotulo, v]) => ({ rotulo, valor: v })).sort((a, b) => b.valor - a.valor);
}

export default async function RelatoriosPage({ searchParams }: PageProps<"/relatorios">) {
  await exigirModulo("relatorios");
  const params = await searchParams;
  const periodo: Periodo = typeof params.periodo === "string" && params.periodo in PERIODOS ? (params.periodo as Periodo) : "90";
  const desde = inicioPeriodo(PERIODOS[periodo]);

  const supabase = await createClient();
  let qNeg = supabase.from("negociacoes").select("id, etapa_id, origem, valor_estimado, criado_em, responsavel:crm_usuarios!negociacoes_responsavel_id_fkey ( nome )").limit(5000);
  if (desde) qNeg = qNeg.gte("criado_em", desde);
  let qAt = supabase.from("atendimentos").select("id, autor:crm_usuarios!atendimentos_autor_id_fkey ( nome )").limit(5000);
  if (desde) qAt = qAt.gte("criado_em", desde);

  const [todasReservas, etapas, negs, ats, clientes] = await Promise.all([listarReservas(), listarEtapas(), qNeg, qAt, listarClientes()]);
  const reservas = todasReservas.filter((r) => !desde || (r.recebidoEm ?? "") >= desde);
  const vendidas = reservas.filter((r) => r.status === "Pago" || r.status === "Sinal pago");
  const faturamento = vendidas.reduce((s, r) => s + r.total, 0);
  const passageiros = vendidas.reduce((s, r) => s + r.lugares, 0);
  const perdidas = reservas.filter((r) => SEM_VAGA.includes(r.status)).length;

  const tipoEtapa = new Map(etapas.map((e) => [e.id, e.tipo]));
  const negociacoes = (negs.data ?? []) as unknown as { etapa_id: number; origem: string; valor_estimado: number | null; responsavel: { nome: string } | null }[];
  const ganhas = negociacoes.filter((n) => tipoEtapa.get(n.etapa_id) === "ganho").length;
  const fechadas = negociacoes.filter((n) => tipoEtapa.get(n.etapa_id) !== "aberta").length;
  const conversao = fechadas ? Math.round((ganhas / fechadas) * 100) : null;

  const porMes = somar(vendidas, (r) => (r.recebidoEm ?? "").slice(0, 7), (r) => r.total).sort((a, b) => b.rotulo.localeCompare(a.rotulo)).slice(0, 12)
    .map((l) => ({ ...l, rotulo: l.rotulo ? formatoData("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${l.rotulo}-15T12:00:00Z`)) : "—" }));
  const porDestino = somar(vendidas, (r) => r.destino, (r) => r.lugares).slice(0, 10);
  const porOrigem = somar(negociacoes, (n) => NOME_ORIGEM[n.origem] ?? n.origem, () => 1);
  const porVendedor = somar(negociacoes.filter((n) => tipoEtapa.get(n.etapa_id) === "ganho"), (n) => n.responsavel?.nome ?? "Sem responsável", () => 1);
  const porAtendente = somar((ats.data ?? []) as unknown as { autor: { nome: string } | null }[], (a) => a.autor?.nome ?? "—", () => 1);
  const riscos: Risco[] = ["Novo", "Ativo", "Atenção", "Em risco", "Perdido"];

  return (
    <>
      <CabecalhoPagina titulo="Relatórios" descricao="Vendas do site, origem dos leads, conversão do funil e base de clientes. Reservas canceladas ou com prazo vencido não contam como venda." />

      <nav aria-label="Período" className="mb-6 flex gap-1.5">
        {(Object.keys(PERIODOS) as Periodo[]).map((p) => (
          <Link key={p} href={`/relatorios?periodo=${p}`} aria-current={periodo === p ? "page" : undefined}
            className={clsx("rounded-full px-3.5 py-1.5 text-sm font-medium transition", periodo === p ? "bg-primaria text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50")}>
            {p === "tudo" ? "Tudo" : p === "365" ? "12 meses" : `${p} dias`}
          </Link>
        ))}
      </nav>

      <section className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores">
        {[
          { t: "Faturamento (reservas confirmadas)", v: formatarMoeda(faturamento), n: `${vendidas.length} reservas` },
          { t: "Passageiros confirmados", v: String(passageiros), n: vendidas.length ? `ticket médio ${formatarMoeda(faturamento / vendidas.length)}` : "—" },
          { t: "Reservas perdidas", v: String(perdidas), n: "canceladas ou prazo vencido" },
          { t: "Conversão do funil", v: conversao === null ? "—" : `${conversao}%`, n: `${ganhas} ganhas de ${fechadas} encerradas` },
        ].map((k) => (
          <div key={k.t} className="cartao p-5">
            <p className="text-sm font-medium text-slate-500">{k.t}</p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{k.v}</p>
            <p className="mt-1 text-xs text-slate-400">{k.n}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="cartao p-5"><h2 className="mb-4 font-semibold text-slate-900">Faturamento por mês</h2><Barras linhas={porMes} formato={formatarMoeda} /></section>
        <section className="cartao p-5"><h2 className="mb-4 font-semibold text-slate-900">Destinos mais vendidos <span className="text-sm font-normal text-slate-400">(passageiros)</span></h2><Barras linhas={porDestino} /></section>
        <section className="cartao p-5"><h2 className="mb-4 font-semibold text-slate-900">De onde vêm os leads</h2><Barras linhas={porOrigem} /></section>
        <section className="cartao p-5"><h2 className="mb-4 font-semibold text-slate-900">Vendas ganhas por vendedor</h2><Barras linhas={porVendedor} /></section>
        <section className="cartao p-5"><h2 className="mb-4 font-semibold text-slate-900">Atendimentos por pessoa</h2><Barras linhas={porAtendente} /></section>
        <section className="cartao p-5">
          <h2 className="mb-4 font-semibold text-slate-900">Base de clientes <span className="text-sm font-normal text-slate-400">({clientes.length})</span></h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {riscos.map((r) => (
              <li key={r}>
                <Link href={`/clientes?risco=${encodeURIComponent(r)}`} className="block rounded-xl bg-slate-50 p-3 hover:bg-slate-100">
                  <span className={`selo ${COR_RISCO[r]}`}>{r}</span>
                  <p className="mt-1 text-2xl font-bold text-slate-900">{clientes.filter((c) => c.risco === r).length}</p>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-400">Em risco e Perdidos são os melhores para uma campanha de retorno.</p>
        </section>
      </div>
    </>
  );
}
