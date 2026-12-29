import type { Metadata } from "next";
import Link from "@/components/link";
import clsx from "clsx";
import { CalendarPlus, Download, ExternalLink, EyeOff, ImageIcon, Pencil } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { FormAcao } from "@/components/form-acao";
import { exigirModulo } from "@/lib/sessao";
import { getModulo } from "@/lib/permissoes";
import { formatarMoeda } from "@/lib/formato";
import { listarViagensAgenda, ocupadasPorViagem } from "@/lib/viagens-servidor";
import { NOME_CATEGORIA_VIAGEM, paraSite, viagemPassou, type ViagemAgenda } from "@/lib/viagens";
import { alternarAtivo, importarDaPlanilha } from "./actions";
import { formatoData } from "@/lib/intl";

export const metadata: Metadata = { title: getModulo("pacotes").titulo };

const FILTROS = [
  { k: "venda", t: "À venda" },
  { k: "inativas", t: "Fora do site" },
  { k: "passadas", t: "Já aconteceram" },
  { k: "todas", t: "Todas" },
] as const;

function Vagas({ v, ocupadas }: { v: ViagemAgenda; ocupadas: number }) {
  if (v.vagas == null) return <span className="text-slate-500">{ocupadas ? `${ocupadas} reservado(s)` : "sem limite"}</span>;
  const livres = v.vagas - ocupadas;
  const pct = Math.min(100, Math.round((ocupadas / v.vagas) * 100));
  return (
    <div className="min-w-28">
      <p className={clsx("text-xs font-semibold", livres <= 0 ? "text-red-700" : livres <= 5 ? "text-amber-700" : "text-slate-700")}>
        {livres <= 0 ? "Lotada" : `${livres} livre${livres === 1 ? "" : "s"}`} <span className="font-normal text-slate-400">· {ocupadas}/{v.vagas}</span>
      </p>
      <div className="mt-1 h-1.5 rounded-full bg-slate-100">
        <div className={clsx("h-1.5 rounded-full", livres <= 0 ? "bg-red-500" : livres <= 5 ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default async function AgendaViagensPage({ searchParams }: PageProps<"/pacotes">) {
  const perfil = await exigirModulo("pacotes");
  const gestao = perfil.papel !== "vendedor";
  const sp = await searchParams;
  const filtro = (FILTROS.find((f) => f.k === sp.f)?.k ?? "venda") as (typeof FILTROS)[number]["k"];
  const hoje = formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const [todas, ocupadas] = await Promise.all([listarViagensAgenda(), ocupadasPorViagem()]);

  const lista = todas.filter((v) => {
    const passou = viagemPassou(v, hoje);
    if (filtro === "venda") return v.ativo && !passou;
    if (filtro === "inativas") return !v.ativo && !passou;
    if (filtro === "passadas") return passou;
    return true;
  });
  if (filtro === "passadas") lista.reverse();

  // agrupa por mês como no site
  const grupos: { mes: string; itens: ViagemAgenda[] }[] = [];
  for (const v of lista) {
    const mes = `${paraSite(v).mes} ${v.data_ida.slice(0, 4)}`;
    const g = grupos.at(-1);
    if (g && g.mes === mes) g.itens.push(v);
    else grupos.push({ mes, itens: [v] });
  }
  const aVenda = todas.filter((v) => v.ativo && !viagemPassou(v, hoje));
  const lotadas = aVenda.filter((v) => v.vagas != null && (ocupadas[v.id] ?? 0) >= v.vagas).length;

  return (
    <>
      <CabecalhoPagina
        titulo="Agenda de viagens"
        descricao="O que está aqui é o que aparece no site: datas, preços, vagas, fotos e regras de criança. Mudou aqui, o site mostra em até 1 minuto."
        acoes={
          gestao ? (
            <Link href="/pacotes/nova" className="botao-primario">
              <CalendarPlus className="size-4" aria-hidden /> Nova viagem
            </Link>
          ) : null
        }
      />

      {sp.apagada ? <p role="status" className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Viagem apagada.</p> : null}

      {todas.length === 0 ? (
        <div className="cartao mb-6 p-6">
          <h2 className="text-base font-semibold text-slate-900">A agenda ainda está vazia</h2>
          <p className="mt-1 text-sm text-slate-600">Traga as viagens que estão hoje na planilha. Depois disso, cadastre e edite tudo por aqui.</p>
          {gestao ? (
            <div className="mt-4">
              <FormAcao acao={importarDaPlanilha} botao="Trazer viagens da planilha">{null}</FormAcao>
            </div>
          ) : null}
        </div>
      ) : (
        <section className="mb-6 grid gap-4 sm:grid-cols-3" aria-label="Resumo">
          <div className="cartao p-4"><p className="text-xs text-slate-500">À venda no site</p><p className="text-2xl font-bold text-slate-900">{aVenda.length}</p></div>
          <div className="cartao p-4"><p className="text-xs text-slate-500">Lotadas</p><p className="text-2xl font-bold text-slate-900">{lotadas}</p></div>
          <div className="cartao p-4">
            <p className="text-xs text-slate-500">Próxima saída</p>
            <p className="truncate text-base font-semibold text-slate-900">{aVenda[0] ? `${aVenda[0].destino} · ${paraSite(aVenda[0]).data}` : "—"}</p>
          </div>
        </section>
      )}

      <nav aria-label="Filtrar viagens" className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
        {FILTROS.map((f) => (
          <Link
            key={f.k}
            href={f.k === "venda" ? "/pacotes" : `/pacotes?f=${f.k}`}
            aria-current={filtro === f.k ? "page" : undefined}
            className={clsx(
              "shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition",
              filtro === f.k ? "bg-primaria text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50",
            )}
          >
            {f.t}
          </Link>
        ))}
      </nav>

      {grupos.length === 0 && todas.length > 0 ? <p className="cartao p-8 text-center text-sm text-slate-400">Nenhuma viagem aqui.</p> : null}

      <div className="space-y-6">
        {grupos.map((g) => (
          <section key={g.mes} className="cartao overflow-hidden" aria-label={g.mes}>
            <h2 className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{g.mes}</h2>
            <ul className="divide-y divide-slate-100">
              {g.itens.map((v) => {
                const s = paraSite(v);
                return (
                  <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                    <div className="w-20 shrink-0">
                      <p className="text-sm font-bold text-slate-900">{s.data}</p>
                      <p className="text-xs text-slate-500">{s.dia}</p>
                    </div>
                    <div className="min-w-40 flex-1">
                      <Link href={`/pacotes/${encodeURIComponent(v.id)}`} className="font-semibold text-slate-900 hover:text-primaria hover:underline">
                        {v.destino}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {[NOME_CATEGORIA_VIAGEM[v.categoria], v.obs, v.local].filter(Boolean).join(" · ")}
                        {v.selo ? <span className="ml-1.5 rounded-full bg-secundaria/15 px-2 py-0.5 text-[11px] font-semibold text-secundaria">{v.selo}</span> : null}
                        {!v.fotos.length ? <span className="ml-1.5 inline-flex items-center gap-0.5 text-amber-700" title="Sem foto no site"><ImageIcon className="size-3" aria-hidden /> sem foto</span> : null}
                        {!v.ativo ? <span className="ml-1.5 inline-flex items-center gap-0.5 text-slate-500"><EyeOff className="size-3" aria-hidden /> fora do site</span> : null}
                      </p>
                    </div>
                    <p className="w-24 text-right text-sm font-semibold text-slate-900">{formatarMoeda(Number(v.valor))}</p>
                    <Vagas v={v} ocupadas={ocupadas[v.id] ?? 0} />
                    <div className="flex items-center gap-1">
                      <Link href={`/reservas?viagem=${encodeURIComponent(v.id)}`} className="rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100">
                        Reservas
                      </Link>
                      {gestao ? (
                        <>
                          <Link href={`/pacotes/${encodeURIComponent(v.id)}`} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-primaria" aria-label={`Editar ${v.destino}`}>
                            <Pencil className="size-4" aria-hidden />
                          </Link>
                          <form action={alternarAtivo}>
                            <input type="hidden" name="id" value={v.id} />
                            <input type="hidden" name="ativo" value={v.ativo ? "0" : "1"} />
                            <button className="rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50" title={v.ativo ? "Tirar do site" : "Mostrar no site"}>
                              {v.ativo ? "Tirar do site" : "Pôr no site"}
                            </button>
                          </form>
                        </>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      {gestao && todas.length > 0 ? (
        <details className="mt-6 text-sm">
          <summary className="cursor-pointer font-medium text-slate-500">
            <Download className="mr-1 inline size-4" aria-hidden /> Trazer da planilha o que faltar
          </summary>
          <div className="mt-2 max-w-xl">
            <p className="mb-2 text-xs text-slate-500">Só cria as viagens que ainda não existem no CRM. Nada do que você mudou aqui é alterado.</p>
            <FormAcao acao={importarDaPlanilha} botao="Trazer da planilha">{null}</FormAcao>
          </div>
        </details>
      ) : null}
      <p className="mt-6 text-xs text-slate-400">
        <a href="https://boraaliexcursoes.com.br/#viagens" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">
          Ver como está no site <ExternalLink className="size-3" aria-hidden />
        </a>
      </p>
    </>
  );
}
