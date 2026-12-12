import type { Metadata } from "next";
import Link from "next/link";
import clsx from "clsx";
import { MessageCircle, Search, UserPlus } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { getModulo } from "@/lib/permissoes";
import { COR_RISCO, listarClientes, NOME_ORIGEM_CLIENTE, type Risco } from "@/lib/clientes";
import { formatarData, formatarMoeda } from "@/lib/formato";
import { linkWhatsApp, primeiroNome } from "@/lib/whatsapp";

export const metadata: Metadata = { title: getModulo("clientes").titulo };

const RISCOS: Risco[] = ["Novo", "Ativo", "Atenção", "Em risco", "Perdido", "Sem viagens"];

export default async function ClientesPage({ searchParams }: PageProps<"/clientes">) {
  await exigirModulo("clientes");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 80) : "";
  const riscoSel = typeof params.risco === "string" && (RISCOS as string[]).includes(params.risco) ? (params.risco as Risco) : null;

  const todos = await listarClientes(q);
  const lista = riscoSel ? todos.filter((c) => c.risco === riscoSel) : todos;

  const link = (risco: Risco | null) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (risco) p.set("risco", risco);
    const s = p.toString();
    return s ? `/clientes?${s}` : "/clientes";
  };

  return (
    <>
      <CabecalhoPagina
        titulo="Clientes"
        descricao="Todos os clientes da Bora Ali: quem reservou pelo site e os clientes antigos cadastrados aqui. A situação mostra há quanto tempo cada um não viaja."
        acoes={
          <Link href="/clientes/novo" className="botao-primario">
            <UserPlus className="size-4" aria-hidden /> Cadastrar cliente antigo
          </Link>
        }
      />

      <form role="search" className="mb-4 flex max-w-xl gap-2">
        <label className="relative flex-1">
          <span className="sr-only">Buscar cliente</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input name="q" defaultValue={q} placeholder="Nome, CPF, telefone, cidade ou e-mail" className="campo pl-9" />
        </label>
        {riscoSel ? <input type="hidden" name="risco" value={riscoSel} /> : null}
        <button className="botao-secundario">Buscar</button>
      </form>

      <nav aria-label="Filtrar por situação" className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
        {[null, ...RISCOS].map((r) => {
          const n = r ? todos.filter((c) => c.risco === r).length : todos.length;
          if (r && !n) return null;
          return (
            <Link
              key={r ?? "todos"}
              href={link(r)}
              aria-current={riscoSel === r ? "page" : undefined}
              className={clsx(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition",
                riscoSel === r ? "bg-primaria text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50",
              )}
            >
              {r ?? "Todos"}
              <span className={clsx("text-xs", riscoSel === r ? "text-white/80" : "text-slate-400")}>{n}</span>
            </Link>
          );
        })}
      </nav>

      <div className="cartao overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Cliente</th>
                <th className="px-5 py-3 font-semibold">Situação</th>
                <th className="px-5 py-3 font-semibold">Viagens</th>
                <th className="px-5 py-3 font-semibold">Última / próxima viagem</th>
                <th className="px-5 py-3 font-semibold">Total gasto</th>
                <th className="px-5 py-3"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lista.map((c) => {
                const wa = linkWhatsApp(c.telefone, `Olá, ${primeiroNome(c.nome)}! Aqui é da Bora Ali Excursões. Tudo bem?`);
                return (
                  <tr key={c.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <Link href={`/clientes/${c.id}`} className="font-semibold text-slate-900 hover:text-primaria hover:underline">{c.nome}</Link>
                      <p className="text-xs text-slate-500">{[c.cidade, NOME_ORIGEM_CLIENTE[c.origem] ?? c.origem].filter(Boolean).join(" · ")}</p>
                    </td>
                    <td className="px-5 py-3">
                      <span className={`selo ${COR_RISCO[c.risco]}`}>{c.risco}</span>
                      {c.viagemMarcada ? <p className="mt-0.5 text-xs text-emerald-700">viagem marcada</p> : c.diasSemViajar !== null ? <p className="mt-0.5 text-xs text-slate-400">{c.diasSemViajar} dias sem viajar</p> : null}
                    </td>
                    <td className="px-5 py-3 text-slate-700">{c.viagens}</td>
                    <td className="px-5 py-3">
                      <p className="text-slate-800">{c.ultimoDestino ?? "—"}</p>
                      <p className="text-xs text-slate-500">{c.ultimaViagem ? formatarData(c.ultimaViagem) : ""}</p>
                    </td>
                    <td className="px-5 py-3 text-slate-700">{c.gasto ? formatarMoeda(c.gasto) : "—"}</td>
                    <td className="px-5 py-3 text-right">
                      {wa ? (
                        <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp de ${c.nome}`} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100">
                          <MessageCircle className="size-3.5" aria-hidden /> WhatsApp
                        </a>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {lista.length === 0 ? (
                <tr><td colSpan={6} className="px-5 py-12 text-center text-slate-400">{q ? "Nenhum cliente encontrado com essa busca." : "Nenhum cliente ainda."}</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
