import type { Metadata } from "next";
import Link from "@/components/link";
import { CircleAlert, TicketsPlane, UserPlus, Users, Bus, type LucideIcon } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { createClient } from "@/lib/supabase/server";
import { exigirModulo } from "@/lib/sessao";
import { formatoData, formatoNumero } from "@/lib/intl";

export const metadata: Metadata = { title: "Dashboard" };

function saudacao() {
  const h = Number(
    formatoData("pt-BR", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).format(new Date()),
  );
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

function Indicador({ titulo, valor, Icone, cor, nota }: { titulo: string; valor: string; Icone: LucideIcon; cor: "primaria" | "secundaria" | "verde" | "roxo"; nota?: string }) {
  const cores = {
    primaria: "bg-primaria/10 text-primaria",
    secundaria: "bg-secundaria/15 text-secundaria",
    verde: "bg-emerald-50 text-emerald-600",
    roxo: "bg-violet-50 text-violet-600",
  } as const;
  return (
    <div className="cartao p-5">
      <div className="flex items-start justify-between">
        <p className="text-sm font-medium text-slate-500">{titulo}</p>
        <span className={`grid size-10 place-items-center rounded-xl ${cores[cor]}`}>
          <Icone className="size-5" aria-hidden />
        </span>
      </div>
      <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">{valor}</p>
      {nota ? <p className="mt-1 text-xs text-slate-400">{nota}</p> : null}
    </div>
  );
}

const fmt = formatoNumero("pt-BR");

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const perfil = await exigirModulo("dashboard");
  const params = await searchParams;
  const supabase = await createClient();

  const [clientes, reservas, ultimas, novosLeads] = await Promise.all([
    supabase.from("clientes").select("id", { count: "exact", head: true }),
    supabase.from("reservas").select("codigo"),
    supabase
      .from("reservas")
      .select("codigo, nome, destino, data_viagem, status, recebido_em")
      .eq("ordem", 1)
      .order("recebido_em", { ascending: false, nullsFirst: false })
      .limit(6),
    supabase
      .from("negociacoes")
      .select("id, etapa:funil_etapas!inner(sistema_chave)", { count: "exact", head: true })
      .eq("etapa.sistema_chave", "novos_leads"),
  ]);

  const codigos = new Set((reservas.data ?? []).map((r) => r.codigo));
  const primeiroNome = perfil.nome.split(" ")[0];

  return (
    <>
      {params.acesso === "negado" ? (
        <div role="alert" className="mb-6 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <CircleAlert className="size-4 shrink-0" aria-hidden />
          Seu perfil não tem acesso a essa área.
        </div>
      ) : null}

      <CabecalhoPagina
        titulo={`${saudacao()}, ${primeiroNome}!`}
        descricao="Visão geral da agência. Os indicadores comerciais e financeiros completos chegam com os próximos módulos."
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores">
        <Indicador titulo="Clientes" valor={fmt.format(clientes.count ?? 0)} Icone={Users} cor="primaria" nota="Cadastro único (site + gestão)" />
        <Indicador titulo="Reservas" valor={fmt.format(codigos.size)} Icone={TicketsPlane} cor="secundaria" nota="Vindas da planilha do site" />
        <Indicador titulo="Passageiros" valor={fmt.format(reservas.data?.length ?? 0)} Icone={Bus} cor="verde" nota="Somando todas as reservas" />
        <Link href="/leads" className="contents">
          <Indicador titulo="Leads novos" valor={fmt.format(novosLeads.count ?? 0)} Icone={UserPlus} cor="roxo" nota="Na etapa Novos Leads do funil" />
        </Link>
      </section>

      <section className="cartao mt-6 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Últimas reservas do site</h2>
          <Link href="/reservas" className="text-sm font-medium text-primaria hover:underline">Ver todas</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Código</th>
                <th className="px-5 py-3 font-semibold">Titular</th>
                <th className="px-5 py-3 font-semibold">Destino</th>
                <th className="px-5 py-3 font-semibold">Viagem</th>
                <th className="px-5 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(ultimas.data ?? []).map((r) => (
                <tr key={r.codigo} className="hover:bg-slate-50/60">
                  <td className="px-5 py-3 font-mono text-xs text-slate-500">{r.codigo}</td>
                  <td className="px-5 py-3 font-medium text-slate-800">{r.nome ?? "—"}</td>
                  <td className="px-5 py-3 text-slate-600">{r.destino ?? "—"}</td>
                  <td className="px-5 py-3 text-slate-600">{r.data_viagem ?? "—"}</td>
                  <td className="px-5 py-3">
                    <span className="inline-flex rounded-full bg-primaria/10 px-2.5 py-1 text-xs font-semibold text-primaria">
                      {r.status ?? "—"}
                    </span>
                  </td>
                </tr>
              ))}
              {(ultimas.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-400">Nenhuma reserva sincronizada ainda.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
