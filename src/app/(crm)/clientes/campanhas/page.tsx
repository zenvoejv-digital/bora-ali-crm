import type { Metadata } from "next";
import Link from "@/components/link";
import clsx from "clsx";
import { CircleAlert, Info } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { listarClientes } from "@/lib/clientes";
import { carregarAgendaViagens } from "@/lib/agenda-viagens";
import { FAIXAS, faixaDoRisco, recomendar, type Faixa, type ViagemAgenda } from "@/lib/recomendacao";
import { AbasClientes } from "../abas";
import { GrupoCampanha, type ClienteCampanha } from "./grupo";

export const metadata: Metadata = { title: "Campanhas por viagem" };

const DIAS_REENVIO = 30;

/** Dias desde a última recomendação enviada a cada cliente (últimos 60 dias). */
async function diasDesdeUltimaRecomendacao(): Promise<Map<number, number>> {
  const supabase = await createClient();
  const agora = Date.now();
  const { data } = await supabase
    .from("atendimentos")
    .select("cliente_id, criado_em")
    .ilike("resumo", "Recomendação de viagem enviada%")
    .gte("criado_em", new Date(agora - 60 * 86_400_000).toISOString())
    .order("criado_em", { ascending: false })
    .limit(5000);
  const m = new Map<number, number>();
  for (const e of data ?? []) {
    if (!m.has(e.cliente_id)) m.set(e.cliente_id, Math.floor((agora - new Date(e.criado_em).getTime()) / 86_400_000));
  }
  return m;
}

export default async function CampanhasPage({ searchParams }: PageProps<"/clientes/campanhas">) {
  await exigirModulo("clientes");
  const params = await searchParams;
  const faixaSel = FAIXAS.some((f) => f.id === params.faixa) ? (params.faixa as Faixa) : null;
  const incluirSemAutorizacao = params.todos === "1";
  const incluirRecentes = params.recentes === "1";

  const [clientes, agenda, ultimoEnvio] = await Promise.all([listarClientes(), carregarAgendaViagens(), diasDesdeUltimaRecomendacao()]);

  // cada cliente → viagem recomendada + faixa de tempo
  const linhas = clientes
    .filter((c) => !c.viagemMarcada) // quem já tem viagem marcada não entra na campanha
    .map((c) => {
      const viagem = recomendar(agenda.viagens, c.destinos);
      const cliente: ClienteCampanha = {
        id: c.id,
        nome: c.nome,
        telefone: c.telefone,
        faixa: faixaDoRisco(c.risco),
        diasSemViajar: c.diasSemViajar,
        ultimoDestino: c.ultimoDestino,
        aceitaNovidades: c.aceita_novidades,
        enviadoHa: ultimoEnvio.get(c.id) ?? null,
      };
      return { viagem, cliente };
    })
    .filter((l): l is { viagem: ViagemAgenda; cliente: ClienteCampanha } => !!l.viagem);

  const base = linhas.filter(
    (l) => (incluirSemAutorizacao || l.cliente.aceitaNovidades) && (incluirRecentes || l.cliente.enviadoHa === null || l.cliente.enviadoHa >= DIAS_REENVIO),
  );
  const contagem = new Map<Faixa, number>();
  base.forEach((l) => contagem.set(l.cliente.faixa, (contagem.get(l.cliente.faixa) ?? 0) + 1));
  const filtradas = faixaSel ? base.filter((l) => l.cliente.faixa === faixaSel) : base;

  // agrupa pela viagem recomendada (ordem da agenda); dentro, quem está há mais tempo sem viajar primeiro
  const ordemFaixa: Faixa[] = ["risco", "atencao", "perdidos", "recentes", "sem-viagens"];
  const grupos = new Map<string, { viagem: ViagemAgenda; clientes: ClienteCampanha[] }>();
  for (const l of filtradas) {
    const g = grupos.get(l.viagem.id) ?? { viagem: l.viagem, clientes: [] };
    g.clientes.push(l.cliente);
    grupos.set(l.viagem.id, g);
  }
  const listaGrupos = [...grupos.values()]
    .map((g) => ({ ...g, clientes: g.clientes.sort((a, b) => ordemFaixa.indexOf(a.faixa) - ordemFaixa.indexOf(b.faixa) || (b.diasSemViajar ?? 0) - (a.diasSemViajar ?? 0)) }))
    .sort((a, b) => b.clientes.length - a.clientes.length);

  const href = (mudar: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const atual: Record<string, string | null> = { faixa: faixaSel, todos: incluirSemAutorizacao ? "1" : null, recentes: incluirRecentes ? "1" : null, ...mudar };
    for (const [k, v] of Object.entries(atual)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/clientes/campanhas?${s}` : "/clientes/campanhas";
  };

  return (
    <>
      <CabecalhoPagina
        titulo="Clientes"
        descricao="Campanhas por viagem: cada cliente recebe a viagem da agenda que combina com o que ele já fez (mesma regra do painel da planilha). Quem tem a mesma recomendação fica no mesmo grupo, com a mensagem pronta."
      />
      <AbasClientes ativa="campanhas" />

      {agenda.fonte === "nenhuma" ? (
        <div role="alert" className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          Não foi possível ler a agenda de viagens agora (planilha e site fora do ar). Tente de novo em alguns minutos.
        </div>
      ) : null}

      <div className="mb-4 flex flex-col gap-3">
        <nav aria-label="Tempo desde a última viagem" className="flex gap-1.5 overflow-x-auto pb-1">
          {[null, ...FAIXAS.map((f) => f.id)].map((f) => {
            const info = FAIXAS.find((x) => x.id === f);
            const n = f ? contagem.get(f) ?? 0 : base.length;
            if (f && !n) return null;
            return (
              <Link
                key={f ?? "todas"}
                href={href({ faixa: f })}
                aria-current={faixaSel === f ? "page" : undefined}
                title={info?.descricao}
                className={clsx(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition",
                  faixaSel === f ? "bg-primaria text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50",
                )}
              >
                {info?.nome ?? "Qualquer tempo"}
                <span className={clsx("text-xs", faixaSel === f ? "text-white/80" : "text-slate-400")}>{n}</span>
              </Link>
            );
          })}
        </nav>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link href={href({ todos: incluirSemAutorizacao ? null : "1" })} className="inline-flex items-center gap-2 text-slate-600 hover:text-slate-900">
            <span className={clsx("grid size-4 place-items-center rounded border", incluirSemAutorizacao ? "border-primaria bg-primaria text-white" : "border-slate-300")} aria-hidden>{incluirSemAutorizacao ? "✓" : ""}</span>
            Mostrar também quem não autorizou novidades (sem botão de envio)
          </Link>
          <Link href={href({ recentes: incluirRecentes ? null : "1" })} className="inline-flex items-center gap-2 text-slate-600 hover:text-slate-900">
            <span className={clsx("grid size-4 place-items-center rounded border", incluirRecentes ? "border-primaria bg-primaria text-white" : "border-slate-300")} aria-hidden>{incluirRecentes ? "✓" : ""}</span>
            Incluir quem já recebeu recomendação nos últimos {DIAS_REENVIO} dias
          </Link>
        </div>
      </div>

      <p className="mb-4 flex items-start gap-2 text-sm text-slate-500">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          {filtradas.length} cliente{filtradas.length === 1 ? "" : "s"} em {listaGrupos.length} viage{listaGrupos.length === 1 ? "m" : "ns"}.
          Quem já tem viagem marcada fica de fora. Cada envio abre o WhatsApp com a mensagem pronta e fica anotado no histórico do cliente.
        </span>
      </p>

      <div className="space-y-4">
        {listaGrupos.map((g) => (
          <GrupoCampanha key={g.viagem.id} viagem={g.viagem} clientes={g.clientes} faixaFiltro={faixaSel} />
        ))}
        {listaGrupos.length === 0 && agenda.fonte !== "nenhuma" ? (
          <div className="cartao px-5 py-12 text-center text-slate-400">Nenhum cliente nesse filtro.</div>
        ) : null}
      </div>
    </>
  );
}
