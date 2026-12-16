import type { Metadata } from "next";
import Link from "next/link";
import clsx from "clsx";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { AvisoLembretes } from "@/components/aviso-lembretes";
import { carregarLembretes } from "@/lib/lembretes-servidor";
import { Campo, FormAcao } from "@/components/form-acao";
import { exigirModulo } from "@/lib/sessao";
import { getModulo } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import { CANAIS, formatarDiaHora, listarAtendimentos, NOME_CANAL, type Canal } from "@/lib/atendimentos";
import { formatarData, tempoRelativo } from "@/lib/formato";
import { registrarAtendimento } from "../clientes/actions";

export const metadata: Metadata = { title: getModulo("atendimentos").titulo };

export default async function AtendimentosPage({ searchParams }: PageProps<"/atendimentos">) {
  const perfil = await exigirModulo("atendimentos");
  const params = await searchParams;
  const canal = typeof params.canal === "string" && (CANAIS as readonly string[]).includes(params.canal) ? (params.canal as Canal) : undefined;
  const supabase = await createClient();
  const [lista, clientes, lembretes] = await Promise.all([
    listarAtendimentos({ canal, limite: 200 }),
    supabase.from("clientes").select("id, nome").order("nome").limit(2000),
    carregarLembretes(perfil.userId),
  ]);

  return (
    <>
      <CabecalhoPagina
        titulo="Atendimentos"
        descricao="Registro de cada conversa com cliente (WhatsApp, ligação, loja). Assim qualquer pessoa da equipe sabe o que já foi falado antes de responder."
      />
      <AvisoLembretes resumo={lembretes} so="retornos" />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div>
          <nav aria-label="Filtrar por canal" className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
            {[undefined, ...CANAIS].map((k) => (
              <Link
                key={k ?? "todos"}
                href={k ? `/atendimentos?canal=${k}` : "/atendimentos"}
                aria-current={canal === k ? "page" : undefined}
                className={clsx(
                  "shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition",
                  canal === k ? "bg-primaria text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50",
                )}
              >
                {k ? NOME_CANAL[k] : "Todos"}
              </Link>
            ))}
          </nav>
          <ol className="space-y-3">
            {lista.map((a) => (
              <li key={a.id} className="cartao p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  {a.cliente ? (
                    <Link href={`/clientes/${a.cliente.id}`} className="font-semibold text-slate-900 hover:text-primaria hover:underline">{a.cliente.nome}</Link>
                  ) : <span className="font-semibold text-slate-900">—</span>}
                  <span className="text-xs text-slate-500">{formatarDiaHora(a.criado_em)} ({tempoRelativo(a.criado_em)})</span>
                </div>
                <p className="text-xs text-slate-500"><strong className="text-slate-700">{NOME_CANAL[a.canal]}</strong> · por {a.autor?.nome ?? "—"}</p>
                <p className="mt-2 whitespace-pre-line text-sm text-slate-800">{a.resumo}</p>
                {a.proximo_passo || a.retorno_em ? (
                  <p className="mt-1 text-xs font-medium text-primaria">
                    {[a.proximo_passo, a.retorno_em ? `retorno em ${formatarData(a.retorno_em)}` : null].filter(Boolean).join(" · ")}
                  </p>
                ) : null}
              </li>
            ))}
            {lista.length === 0 ? <li className="cartao p-10 text-center text-sm text-slate-400">Nenhum atendimento registrado ainda.</li> : null}
          </ol>
        </div>
        <aside className="cartao h-fit p-5">
          <h2 className="mb-1 text-base font-semibold text-slate-900">Registrar atendimento</h2>
          <p className="mb-4 text-sm text-slate-500">Cliente novo? <Link href="/clientes/novo" className="font-medium text-primaria hover:underline">Cadastre primeiro</Link>.</p>
          <FormAcao acao={registrarAtendimento} botao="Registrar">
            <Campo rotulo="Cliente *">
              <select name="cliente_id" required className="campo" defaultValue="">
                <option value="" disabled>Escolha…</option>
                {(clientes.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </Campo>
            <Campo rotulo="Canal">
              <select name="canal" className="campo" defaultValue="whatsapp">
                {CANAIS.map((k) => <option key={k} value={k}>{NOME_CANAL[k]}</option>)}
              </select>
            </Campo>
            <Campo rotulo="O que foi conversado *"><textarea name="resumo" required rows={3} maxLength={4000} className="campo" /></Campo>
            <Campo rotulo="Próximo passo"><input name="proximo_passo" maxLength={500} className="campo" /></Campo>
            <Campo rotulo="Retornar em" dica="Cria um lembrete na sua agenda."><input name="retorno_em" type="date" className="campo" /></Campo>
          </FormAcao>
        </aside>
      </div>
    </>
  );
}
