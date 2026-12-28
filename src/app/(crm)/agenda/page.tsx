import type { Metadata } from "next";
import Link from "@/components/link";
import clsx from "clsx";
import { Check, MessageCircle, RotateCcw, Trash2 } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { AvisoLembretes } from "@/components/aviso-lembretes";
import { carregarLembretes } from "@/lib/lembretes-servidor";
import { Campo, FormAcao } from "@/components/form-acao";
import { exigirModulo } from "@/lib/sessao";
import { getModulo } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import { BuscaCliente } from "@/components/busca-cliente";
import { opcoesDeClientes } from "@/lib/opcoes-cliente";
import { diaSP, formatarDiaHora, hojeSP, listarAgenda, type ItemAgenda } from "@/lib/atendimentos";
import { linkWhatsApp, primeiroNome } from "@/lib/whatsapp";
import { apagarItem, concluirItem, criarItem, reabrirItem } from "./actions";

export const metadata: Metadata = { title: getModulo("agenda").titulo };

function Item({ i, feito }: { i: ItemAgenda; feito?: boolean }) {
  const wa = i.cliente ? linkWhatsApp(i.cliente.telefone, `Olá, ${primeiroNome(i.cliente.nome)}! Aqui é da Bora Ali Excursões.`) : null;
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className={clsx("font-medium", feito ? "text-slate-400 line-through" : "text-slate-900")}>{i.titulo}</p>
        <p className="text-xs text-slate-500">
          {formatarDiaHora(i.quando)} · {i.responsavel?.nome ?? "—"}
          {i.cliente ? <> · <Link href={`/clientes/${i.cliente.id}`} className="font-medium text-primaria hover:underline">{i.cliente.nome}</Link></> : null}
        </p>
        {i.descricao ? <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{i.descricao}</p> : null}
        {(() => {
          const cod = /^(?:quitar|vencida|decidir):(BA-[A-Z0-9]+)/.exec(i.chave ?? "")?.[1];
          return cod ? (
            <p className="mt-1 text-xs">
              <span className="mr-2 rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-800">Criado pelo CRM · conclui sozinho quando resolver</span>
              <Link href={`/reservas/${cod}`} className="font-semibold text-primaria hover:underline">Abrir reserva {cod}</Link>
            </p>
          ) : null;
        })()}
      </div>
      <div className="flex items-center gap-1.5">
        {wa && !feito ? (
          <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp de ${i.cliente?.nome}`} className="rounded-lg bg-emerald-50 p-2 text-emerald-700 hover:bg-emerald-100">
            <MessageCircle className="size-4" aria-hidden />
          </a>
        ) : null}
        <form action={feito ? reabrirItem : concluirItem}>
          <input type="hidden" name="id" value={i.id} />
          <button className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
            {feito ? <><RotateCcw className="size-3.5" aria-hidden /> Reabrir</> : <><Check className="size-3.5 text-emerald-600" aria-hidden /> Feito</>}
          </button>
        </form>
        <form action={apagarItem}>
          <input type="hidden" name="id" value={i.id} />
          <button className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Apagar lembrete">
            <Trash2 className="size-4" aria-hidden />
          </button>
        </form>
      </div>
    </li>
  );
}

function Grupo({ titulo, itens, cor, vazio }: { titulo: string; itens: ItemAgenda[]; cor: string; vazio?: string }) {
  if (!itens.length && !vazio) return null;
  return (
    <section className="cartao p-5" aria-label={titulo}>
      <h2 className={clsx("text-sm font-semibold uppercase tracking-wide", cor)}>{titulo} <span className="text-slate-400">({itens.length})</span></h2>
      {itens.length ? <ul className="divide-y divide-slate-100">{itens.map((i) => <Item key={i.id} i={i} />)}</ul> : <p className="mt-2 text-sm text-slate-400">{vazio}</p>}
    </section>
  );
}

export default async function AgendaPage() {
  const perfil = await exigirModulo("agenda");
  const supabase = await createClient();
  const [abertos, feitos, clientes, equipe] = await Promise.all([
    listarAgenda({ abertos: true }),
    listarAgenda({ abertos: false, limite: 15 }),
    opcoesDeClientes(),
    perfil.papel === "vendedor" ? Promise.resolve({ data: [] as { user_id: string; nome: string }[] }) : supabase.from("crm_usuarios").select("user_id, nome").eq("ativo", true).order("nome"),
  ]);
  const lembretes = await carregarLembretes(perfil.userId);
  const hoje = hojeSP();
  const atrasados = abertos.filter((i) => diaSP(i.quando) < hoje);
  const deHoje = abertos.filter((i) => diaSP(i.quando) === hoje);
  const proximos = abertos.filter((i) => diaSP(i.quando) > hoje);

  return (
    <>
      <CabecalhoPagina
        titulo="Agenda"
        descricao={perfil.papel === "vendedor" ? "Seus retornos e lembretes. Os retornos marcados nos atendimentos aparecem aqui sozinhos." : "Retornos e lembretes da equipe. Os retornos marcados nos atendimentos aparecem aqui sozinhos."}
      />
      <AvisoLembretes resumo={lembretes} />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Grupo titulo="Atrasados" itens={atrasados} cor="text-red-700" />
          <Grupo titulo="Hoje" itens={deHoje} cor="text-primaria" vazio="Nada para hoje." />
          <Grupo titulo="Próximos" itens={proximos} cor="text-slate-700" vazio="Nenhum lembrete marcado." />
          {feitos.length ? (
            <details className="cartao p-5">
              <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-500">Concluídos recentes</summary>
              <ul className="divide-y divide-slate-100">{feitos.map((i) => <Item key={i.id} i={i} feito />)}</ul>
            </details>
          ) : null}
        </div>
        <aside className="cartao h-fit p-5">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Novo lembrete</h2>
          <FormAcao acao={criarItem} botao="Criar lembrete">
            <Campo rotulo="O que fazer *"><input name="titulo" required maxLength={150} className="campo" placeholder="Ex.: confirmar ônibus de Copacabana" /></Campo>
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="Dia *"><input name="dia" type="date" required defaultValue={hoje} className="campo" /></Campo>
              <Campo rotulo="Hora"><input name="hora" type="time" defaultValue="09:00" className="campo" /></Campo>
            </div>
            <Campo rotulo="Cliente (opcional)">
              <BuscaCliente opcoes={clientes} />
            </Campo>
            {equipe.data && equipe.data.length > 1 ? (
              <Campo rotulo="Para quem">
                <select name="responsavel_id" className="campo" defaultValue={perfil.userId}>
                  {equipe.data.map((u) => <option key={u.user_id} value={u.user_id}>{u.nome}</option>)}
                </select>
              </Campo>
            ) : null}
            <Campo rotulo="Detalhes"><textarea name="descricao" rows={2} maxLength={2000} className="campo" /></Campo>
          </FormAcao>
        </aside>
      </div>
    </>
  );
}
