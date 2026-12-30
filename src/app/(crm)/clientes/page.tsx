import type { Metadata } from "next";
import Link from "@/components/link";
import clsx from "clsx";
import { Cake, MessageCircle, Search, SlidersHorizontal, UserPlus, X } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { CartaoAniversario } from "@/components/cartao-aniversario";
import { exigirModulo, getMarca } from "@/lib/sessao";
import { getModulo } from "@/lib/permissoes";
import { Paginacao, paginar } from "@/components/paginacao";
import { COR_RISCO, listarClientes, NOME_ORIGEM_CLIENTE, type Risco } from "@/lib/clientes";
import { filtrarClientes, opcoesDeViagem, viagensQueBatem, type FiltroClientes } from "@/lib/filtro-clientes";
import { aniversario, hojeSP, MESES, quandoAniversario } from "@/lib/aniversario";
import { formatarData, formatarMoeda } from "@/lib/formato";
import { linkWhatsApp, primeiroNome } from "@/lib/whatsapp";
import { AbasClientes } from "./abas";

export const metadata: Metadata = { title: getModulo("clientes").titulo };

const RISCOS: Risco[] = ["Novo", "Ativo", "Atenção", "Em risco", "Perdido", "Sem viagens"];

const texto = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export default async function ClientesPage({ searchParams }: PageProps<"/clientes">) {
  await exigirModulo("clientes");
  const params = await searchParams;
  const q = texto(params.q);
  const riscoSel = typeof params.risco === "string" && (RISCOS as string[]).includes(params.risco) ? (params.risco as Risco) : null;
  const mesNum = Number(texto(params.aniversario, 2));
  const filtro: FiltroClientes = {
    destino: texto(params.destino) || undefined,
    ano: /^\d{4}$/.test(texto(params.ano, 4)) ? Number(params.ano) : undefined,
    viagens: params.viagens === "todas" ? "todas" : "realizadas",
    mesAniversario: mesNum >= 1 && mesNum <= 12 ? mesNum : undefined,
    novidades: params.novidades === "1",
  };
  const filtrando = !!(filtro.destino || filtro.ano || filtro.mesAniversario || filtro.novidades || filtro.viagens === "todas");
  const abaAniversario = !!filtro.mesAniversario && filtro.mesAniversario === hojeSP().mes && !filtro.destino && !filtro.ano;

  const [todos, marca] = await Promise.all([listarClientes(q), getMarca()]);
  const filtrados = filtrarClientes(todos, filtro);
  const lista = riscoSel ? filtrados.filter((c) => c.risco === riscoSel) : filtrados;
  const { itens: naPagina, ...pg } = paginar(lista, params.pag, 40);
  const opcoes = opcoesDeViagem(todos, filtro.viagens);

  const link = (risco: Risco | null) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (typeof v === "string" && v && k !== "risco" && k !== "pag") p.set(k, v);
    if (risco) p.set("risco", risco);
    const s = p.toString();
    return s ? `/clientes?${s}` : "/clientes";
  };

  const mostrarAniv = !!filtro.mesAniversario;

  return (
    <>
      <CabecalhoPagina
        titulo="Clientes"
        descricao="Todos os clientes da Bora Ali: quem reservou pelo site e os clientes antigos cadastrados aqui. Filtre por viagens feitas, aniversário e situação."
        acoes={
          <Link href="/clientes/novo" className="botao-primario">
            <UserPlus className="size-4" aria-hidden /> Cadastrar clientes
          </Link>
        }
      />

      <AbasClientes ativa={abaAniversario ? "aniversariantes" : "todos"} />

      <form role="search" className="cartao mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))_auto] lg:items-end">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-slate-500">Buscar</span>
          <span className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input name="q" defaultValue={q} placeholder="Nome, CPF, telefone ou código da reserva" className="campo pl-9" />
          </span>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-slate-500">Viajou para</span>
          <select name="destino" defaultValue={filtro.destino ?? ""} className="campo">
            <option value="">Qualquer destino</option>
            {opcoes.destinos.map((d) => <option key={d} value={d}>{d}</option>)}
            {filtro.destino && !opcoes.destinos.includes(filtro.destino) ? <option value={filtro.destino}>{filtro.destino}</option> : null}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-slate-500">Ano da viagem</span>
          <select name="ano" defaultValue={filtro.ano ? String(filtro.ano) : ""} className="campo">
            <option value="">Qualquer ano</option>
            {opcoes.anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-slate-500">Viagens</span>
          <select name="viagens" defaultValue={filtro.viagens} className="campo">
            <option value="realizadas">Já realizadas</option>
            <option value="todas">Incluir as marcadas</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-slate-500">Aniversário em</span>
          <select name="aniversario" defaultValue={filtro.mesAniversario ? String(filtro.mesAniversario) : ""} className="campo">
            <option value="">Qualquer mês</option>
            {MESES.map((m, i) => <option key={m} value={i + 1}>{m.charAt(0).toUpperCase() + m.slice(1)}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-1">
          <button className="botao-primario"><SlidersHorizontal className="size-4" aria-hidden /> Filtrar</button>
          {filtrando || q ? (
            <Link href="/clientes" className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
              <X className="size-4" aria-hidden /> Limpar
            </Link>
          ) : null}
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600 sm:col-span-2 lg:col-span-6">
          <input type="checkbox" name="novidades" value="1" defaultChecked={filtro.novidades} className="size-4 accent-[var(--cor-primaria)]" />
          Só quem aceita receber novidades (autorizou mensagens de divulgação)
        </label>
        {riscoSel ? <input type="hidden" name="risco" value={riscoSel} /> : null}
      </form>

      <nav aria-label="Filtrar por situação" className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
        {[null, ...RISCOS].map((r) => {
          const n = r ? filtrados.filter((c) => c.risco === r).length : filtrados.length;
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
              {r ?? "Todas as situações"}
              <span className={clsx("text-xs", riscoSel === r ? "text-white/80" : "text-slate-400")}>{n}</span>
            </Link>
          );
        })}
      </nav>

      {mostrarAniv ? (
        <p className="mb-3 text-sm text-slate-500">
          <Cake className="mr-1 inline size-4 text-amber-600" aria-hidden />
          {lista.length} aniversariante{lista.length === 1 ? "" : "s"} em {MESES[filtro.mesAniversario! - 1]}, em ordem do dia. O botão &quot;Cartão&quot; gera a imagem e a mensagem para o WhatsApp.
        </p>
      ) : null}

      <div className="cartao overflow-hidden">
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Cliente</th>
                {mostrarAniv ? <th className="px-5 py-3 font-semibold">Aniversário</th> : null}
                <th className="px-5 py-3 font-semibold">Situação</th>
                <th className="px-5 py-3 font-semibold">{filtro.destino || filtro.ano ? "Viagens que batem" : "Viagens"}</th>
                <th className="px-5 py-3 font-semibold">Última / próxima viagem</th>
                <th className="px-5 py-3 font-semibold">Total gasto</th>
                <th className="px-5 py-3"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {naPagina.map((c) => {
                const wa = linkWhatsApp(c.telefone, `Olá, ${primeiroNome(c.nome)}! Aqui é da Bora Ali Excursões. Tudo bem?`);
                const aniv = aniversario(c.nascimento);
                const batem = filtro.destino || filtro.ano ? viagensQueBatem(c, filtro) : [];
                const quando = aniv ? quandoAniversario(aniv, filtro.mesAniversario) : "";
                return (
                  <tr key={c.id} className={clsx("hover:bg-slate-50/60", aniv?.hoje && mostrarAniv && "bg-amber-50/60")}>
                    <td className="px-5 py-3">
                      <Link href={`/clientes/${c.id}`} className="font-semibold text-slate-900 hover:text-primaria hover:underline">{c.nome}</Link>
                      <p className="text-xs text-slate-500">
                        {[c.cidade, NOME_ORIGEM_CLIENTE[c.origem] ?? c.origem, c.aceita_novidades ? "aceita novidades" : null].filter(Boolean).join(" · ")}
                      </p>
                    </td>
                    {mostrarAniv ? (
                      <td className="whitespace-nowrap px-5 py-3">
                        {aniv ? (
                          <>
                            <p className="font-semibold text-slate-800">{aniv.rotulo}{aniv.idade ? <span className="font-normal text-slate-500"> · {aniv.idade} anos</span> : null}</p>
                            {quando ? <p className={clsx("text-xs", aniv.hoje ? "font-bold text-amber-700" : aniv.passou ? "text-slate-400" : "text-emerald-700")}>{quando}</p> : null}
                          </>
                        ) : "—"}
                      </td>
                    ) : null}
                    <td className="px-5 py-3">
                      <span className={`selo ${COR_RISCO[c.risco]}`}>{c.risco}</span>
                      {c.viagemMarcada ? <p className="mt-0.5 text-xs text-emerald-700">viagem marcada</p> : c.diasSemViajar !== null ? <p className="mt-0.5 text-xs text-slate-400">{c.diasSemViajar} dias sem viajar</p> : null}
                    </td>
                    <td className="px-5 py-3 text-slate-700">
                      {filtro.destino || filtro.ano ? (
                        <ul className="space-y-0.5 text-xs">
                          {batem.slice(0, 3).map((v, i) => <li key={i}>{v.destino} · {v.quando ? formatarData(v.quando) : "sem data"}</li>)}
                          {batem.length > 3 ? <li className="text-slate-400">+{batem.length - 3}</li> : null}
                        </ul>
                      ) : c.viagens}
                    </td>
                    <td className="px-5 py-3">
                      <p className="text-slate-800">{c.ultimoDestino ?? "—"}</p>
                      <p className="text-xs text-slate-500">{c.ultimaViagem ? formatarData(c.ultimaViagem) : ""}</p>
                    </td>
                    <td className="px-5 py-3 text-slate-700">{c.gasto ? formatarMoeda(c.gasto) : "—"}</td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1.5">
                        {aniv && mostrarAniv ? (
                          <CartaoAniversario
                            compacto
                            clienteId={c.id}
                            nome={c.nome}
                            telefone={c.telefone}
                            corPrimaria={marca.corPrimaria}
                            corSecundaria={marca.corSecundaria}
                            logoUrl={marca.logoUrl}
                            empresa={marca.nomeEmpresa}
                          />
                        ) : null}
                        {wa ? (
                          <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp de ${c.nome}`} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100">
                            <MessageCircle className="size-3.5" aria-hidden /> WhatsApp
                          </a>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {lista.length === 0 ? (
                <tr><td colSpan={mostrarAniv ? 7 : 6} className="px-5 py-12 text-center text-slate-400">{q || filtrando ? "Nenhum cliente encontrado com esses filtros." : "Nenhum cliente ainda."}</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
      <Paginacao {...pg} mostrados={naPagina.length} href={(n) => { const u = link(riscoSel); return `${u}${u.includes("?") ? "&" : "?"}pag=${n}`; }} />
    </>
  );
}
