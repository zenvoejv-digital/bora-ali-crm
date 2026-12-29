import type { Metadata } from "next";
import Link from "@/components/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, MessageCircle, Trash2 } from "lucide-react";
import { exigirModulo, getMarca } from "@/lib/sessao";
import { CartaoAniversario } from "@/components/cartao-aniversario";
import { MenoresReserva } from "@/components/menores-reserva";
import { aniversario } from "@/lib/aniversario";
import { createClient } from "@/lib/supabase/server";
import { buscarCliente, COR_RISCO, formatarCpf, NOME_ORIGEM_CLIENTE } from "@/lib/clientes";
import { SeloAniversario } from "@/components/selo-aniversario";
import { corStatus, listarReservas } from "@/lib/reservas";
import { CANAIS, formatarDiaHora, listarAgenda, listarAtendimentos, NOME_CANAL } from "@/lib/atendimentos";
import { formatarData, formatarMoeda, tempoRelativo } from "@/lib/formato";
import { linkWhatsApp, primeiroNome } from "@/lib/whatsapp";
import { Campo, FormAcao } from "@/components/form-acao";
import { ComprovantesDaReserva } from "../../reservas/excluir-comprovante";
import { EditarValores } from "../../reservas/editar-valores";
import { numeroBr } from "@/lib/contrato";
import { AcoesPagamento } from "../../reservas/acoes-pagamento";
import { linkCobrarVencida, linkEnviarContrato, linksCobranca, linksPagoNaLoja } from "@/lib/mensagens-reserva";
import { adicionarViagemAntiga, apagarViagemAntiga, editarCliente, registrarAtendimento } from "../actions";
import { concluirItem } from "../../agenda/actions";
import { JuntarCom } from "./juntar-com";
import { BotaoCobrar } from "../../reservas/cobranca";

export const metadata: Metadata = { title: "Ficha do cliente" };

export default async function ClientePage({ params, searchParams }: PageProps<"/clientes/[id]">) {
  const perfil = await exigirModulo("clientes");
  const gestao = perfil.papel !== "vendedor";
  const { id: idTxt } = await params;
  const sp = await searchParams;
  const id = Number(idTxt);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const ficha = await buscarCliente(id);
  if (!ficha) notFound();
  const { cliente: c, viagensAntigas } = ficha;

  const supabase = await createClient();
  const [reservas, atendimentos, agenda, negs, etapas] = await Promise.all([
    listarReservas({ clienteIds: [id] }),
    listarAtendimentos({ clienteId: id, limite: 100 }),
    listarAgenda({ abertos: true, clienteId: id }),
    supabase.from("negociacoes").select("id, titulo, etapa_id, destino, valor_estimado, criado_em").eq("cliente_id", id).order("criado_em", { ascending: false }),
    supabase.from("funil_etapas").select("id, nome, cor"),
  ]);
  const podeJuntar = perfil.papel === "admin" || perfil.papel === "gestor";
  const outrosClientes = podeJuntar
    ? ((await supabase.from("clientes").select("id, nome, cpf, telefone, cidade, criado_em").order("nome").limit(5000)).data ?? []).map((o) => ({
        id: o.id as number,
        nome: o.nome as string,
        cpfFinal: o.cpf ? String(o.cpf).slice(-2) : null,
        telefone: (o.telefone as string | null) ?? null,
        cidade: (o.cidade as string | null) ?? null,
        criadoEm: o.criado_em as string,
      }))
    : [];
  const criadoEm = outrosClientes.find((o) => o.id === id)?.criadoEm ?? "";
  const etapaPorId = new Map((etapas.data ?? []).map((e) => [e.id, e]));
  const negociacoes = negs.data ?? [];

  const wa = linkWhatsApp(c.telefone, `Olá, ${primeiroNome(c.nome)}! Aqui é da Bora Ali Excursões. Tudo bem?`);
  const aniv = aniversario(c.nascimento);
  const marca = await getMarca();

  return (
    <>
      <Link href="/clientes" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-primaria">
        <ArrowLeft className="size-4" aria-hidden /> Clientes
      </Link>

      {sp.juntado ? (
        <p role="status" className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          Cadastros juntados. Esta é a ficha que ficou (a mais antiga), com tudo o que estava no repetido.
        </p>
      ) : null}

      {sp.novo ? (
        <p role="status" className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          Cliente cadastrado. Em até 10 minutos ele aparece no painel dos gestores (planilha de clientes e inativos).
        </p>
      ) : null}

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{c.nome}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <span className={`selo ${COR_RISCO[c.risco]}`}>{c.risco}</span>
            <span>{NOME_ORIGEM_CLIENTE[c.origem] ?? c.origem}</span>
            {c.viagemMarcada ? <span>· viagem marcada</span> : c.diasSemViajar !== null ? <span>· {c.diasSemViajar} dias sem viajar</span> : null}
            {aniv ? <span>· 🎂 {aniv.rotulo}{aniv.idade ? ` (${aniv.idade} anos)` : ""}{aniv.hoje ? " · hoje!" : aniv.diasAte <= 30 ? ` · em ${aniv.diasAte} dias` : ""}</span> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {aniv ? (
            <CartaoAniversario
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
            <a href={wa} target="_blank" rel="noopener noreferrer" className="botao-primario bg-emerald-600">
              <MessageCircle className="size-4" aria-hidden /> Chamar no WhatsApp
            </a>
          ) : null}
        </div>
      </div>

      <section className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumo">
        {[
          { t: "Viagens", v: String(c.viagens) },
          { t: "Total gasto", v: c.gasto ? formatarMoeda(c.gasto) : "—" },
          { t: c.viagemMarcada ? "Próxima viagem" : "Última viagem", v: c.ultimoDestino ?? "—", n: c.ultimaViagem ? formatarData(c.ultimaViagem) : undefined },
          { t: "Destinos", v: String(c.destinos.length), n: c.destinos.slice(0, 4).join(", ") || undefined },
        ].map((k) => (
          <div key={k.t} className="cartao p-5">
            <p className="text-sm font-medium text-slate-500">{k.t}</p>
            <p className="mt-2 truncate text-2xl font-bold tracking-tight text-slate-900">{k.v}</p>
            {k.n ? <p className="mt-1 truncate text-xs text-slate-400">{k.n}</p> : null}
          </div>
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {/* Atendimentos */}
          <section className="cartao p-5" aria-labelledby="t-atend">
            <h2 id="t-atend" className="text-base font-semibold text-slate-900">Registrar atendimento</h2>
            <p className="mb-4 text-sm text-slate-500">Anote cada conversa. Se marcar uma data de retorno, o lembrete vai para a sua agenda.</p>
            <FormAcao acao={registrarAtendimento} botao="Registrar">
              <input type="hidden" name="cliente_id" value={c.id} />
              <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
                <Campo rotulo="Canal">
                  <select name="canal" className="campo" defaultValue="whatsapp">
                    {CANAIS.map((k) => <option key={k} value={k}>{NOME_CANAL[k]}</option>)}
                  </select>
                </Campo>
                <Campo rotulo="Negociação (opcional)">
                  <select name="negociacao_id" className="campo" defaultValue="">
                    <option value="">—</option>
                    {negociacoes.map((n) => <option key={n.id} value={n.id}>{n.titulo}</option>)}
                  </select>
                </Campo>
              </div>
              <Campo rotulo="O que foi conversado *">
                <textarea name="resumo" required rows={3} maxLength={4000} className="campo" placeholder="Ex.: perguntou sobre Copacabana em março, vai confirmar com o marido" />
              </Campo>
              <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
                <Campo rotulo="Próximo passo"><input name="proximo_passo" maxLength={500} className="campo" placeholder="Ex.: mandar fotos do hotel" /></Campo>
                <Campo rotulo="Retornar em"><input name="retorno_em" type="date" className="campo" /></Campo>
              </div>
            </FormAcao>

            <h3 className="mb-3 mt-6 text-sm font-semibold uppercase tracking-wide text-slate-500">Histórico</h3>
            <ol className="space-y-3">
              {atendimentos.map((a) => (
                <li key={a.id} className="rounded-xl border border-slate-100 p-3">
                  <p className="text-xs text-slate-500">
                    <strong className="text-slate-700">{NOME_CANAL[a.canal]}</strong> · {a.autor?.nome ?? "—"} · {formatarDiaHora(a.criado_em)} ({tempoRelativo(a.criado_em)})
                  </p>
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-800">{a.resumo}</p>
                  {a.proximo_passo || a.retorno_em ? (
                    <p className="mt-1 text-xs font-medium text-primaria">
                      {[a.proximo_passo, a.retorno_em ? `retorno em ${formatarData(a.retorno_em)}` : null].filter(Boolean).join(" · ")}
                    </p>
                  ) : null}
                </li>
              ))}
              {atendimentos.length === 0 ? <li className="text-sm text-slate-400">Nenhum atendimento registrado.</li> : null}
            </ol>
          </section>

          {/* Viagens */}
          <section className="cartao p-5" aria-labelledby="t-viagens">
            <h2 id="t-viagens" className="mb-3 text-base font-semibold text-slate-900">Viagens</h2>
            <ul className="divide-y divide-slate-100">
              {reservas.map((r) => (
                <li key={r.codigo} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-medium text-slate-900">{r.destino} <span className="font-normal text-slate-500">· {r.dataViagem}</span></p>
                    <p className="text-xs text-slate-500">Reserva no site {r.codigo} · {r.passageiros.length} passageiro(s) · {formatarMoeda(r.total)}{r.contratante.cliente_id !== c.id ? ` · acompanhante de ${r.contratante.nome}` : ""}</p>
                    <SeloAniversario descontos={r.aniversariantes} className="mt-1" />
                  </div>
                  <div className="flex items-center gap-2">
                    {r.contratoUrl ? <a href={r.contratoUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-primaria hover:underline">Contrato</a> : null}
                    <span className={`selo ${corStatus(r.status)}`}>{r.status}</span>
                  </div>
                  {r.comprovantesLista.length || r.comprovanteUrl ? (
                    <div className="w-full">
                      {r.comprovanteLeitura ? <p className={`mb-1 text-xs ${r.leituraTom === "alerta" ? "text-red-700" : "text-emerald-700"}`}>{r.comprovanteLeitura}</p> : null}
                      <ComprovantesDaReserva codigo={r.codigo} status={r.status} itens={r.comprovantesLista} driveUrl={r.comprovanteUrl} pode={gestao} />
                    </div>
                  ) : null}
                  {gestao && r.status !== "Cancelada" ? (
                    <div className="w-full"><EditarValores codigo={r.codigo} passageiros={r.passageiros.filter((p) => p.status !== "Cancelada").map((p) => ({ ordem: p.ordem, nome: p.dados.Nome || p.nome || "", valor: numeroBr(p.dados["Valor do passageiro"]) }))} /></div>
                  ) : null}
                  {["Prazo vencido", "Aguardando sinal", "Sinal pago"].includes(r.status) || linkEnviarContrato(r.status, r.passageiros) ? (
                    <div className="-mt-2 w-full"><AcoesPagamento codigo={r.codigo} status={r.status} podeMudar={gestao} decidir={r.decidir} decidirTexto={r.decidirTexto} enviarContrato={linkEnviarContrato(r.status, r.passageiros)} contratoEnviadoEm={r.contratoEnviadoEm} cobradoEm={r.cobradoEm} cobrarVencida={linkCobrarVencida(r.status, r.passageiros)}  pagoNaLoja={r.naLoja ? linksPagoNaLoja(r.status, r.passageiros) : undefined} /></div>
                  ) : null}
                  {(() => {
                    const cob = linksCobranca(r.status, r.contratante, r.quitarAteData ? new Date(r.quitarAteData) : null, String(r.contratante.dados?._crm_k ?? ""), r.passageiros);
                    if (!cob.restante && !cob.total && !cob.sinal) return null;
                    return (
                      <div className="flex w-full flex-wrap items-center gap-2 pt-1">
                        {cob.restante ? (
                          <BotaoCobrar codigo={r.codigo} status={r.status} cobradoEm={r.cobradoEm} tipo="restante" href={cob.restante}>
                            Cobrar restante · {formatarMoeda(r.restante)}{r.quitarAteData ? ` até ${formatarData(r.quitarAteData)}` : ""}
                          </BotaoCobrar>
                        ) : null}
                        {cob.sinal ? (
                          <BotaoCobrar codigo={r.codigo} status={r.status} cobradoEm={r.cobradoEm} tipo="sinal" href={cob.sinal}>
                            Cobrar sinal · {formatarMoeda(r.total / 2)}
                          </BotaoCobrar>
                        ) : null}
                        {cob.total ? (
                          <BotaoCobrar codigo={r.codigo} status={r.status} cobradoEm={r.cobradoEm} tipo="total" href={cob.total}>
                            Cobrar valor inteiro · {formatarMoeda(r.total)}
                          </BotaoCobrar>
                        ) : null}
                        <span className="text-xs text-slate-500">Abre o WhatsApp com o valor, o Pix copia e cola e o link do comprovante. A reserva vai para &quot;A resolver&quot; em Reservas.</span>
                      </div>
                    );
                  })()}
                  {r.menores.length ? (
                    <div className="w-full pt-1">
                      <MenoresReserva menores={r.menores} codigo={r.codigo} destino={r.destino} />
                    </div>
                  ) : null}
                </li>
              ))}
              {viagensAntigas.map((v) => (
                <li key={`a${v.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-medium text-slate-900">{v.destino} <span className="font-normal text-slate-500">· {formatarData(v.data_viagem)}</span></p>
                    <p className="text-xs text-slate-500">Viagem antiga{v.valor ? ` · ${formatarMoeda(v.valor)}` : ""}{v.observacoes ? ` · ${v.observacoes}` : ""}</p>
                  </div>
                  {gestao ? <form action={apagarViagemAntiga}>
                    <input type="hidden" name="id" value={v.id} />
                    <input type="hidden" name="cliente_id" value={c.id} />
                    <button className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600" aria-label={`Apagar viagem ${v.destino}`}>
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </form> : null}
                </li>
              ))}
              {reservas.length + viagensAntigas.length === 0 ? <li className="py-2 text-sm text-slate-400">Nenhuma viagem ainda.</li> : null}
            </ul>
            <details className="mt-4 rounded-xl bg-slate-50 p-3">
              <summary className="cursor-pointer text-sm font-semibold text-primaria">Adicionar viagem antiga</summary>
              <FormAcao acao={adicionarViagemAntiga} botao="Adicionar" className="mt-3 space-y-3">
                <input type="hidden" name="cliente_id" value={c.id} />
                <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
                  <Campo rotulo="Destino *"><input name="destino" required maxLength={150} className="campo" /></Campo>
                  <Campo rotulo="Data"><input name="data_viagem" type="date" className="campo" /></Campo>
                  <Campo rotulo="Valor (R$)"><input name="valor" inputMode="decimal" className="campo" placeholder="0,00" /></Campo>
                </div>
                <Campo rotulo="Observação"><input name="observacoes" maxLength={500} className="campo" /></Campo>
              </FormAcao>
            </details>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="cartao p-5" aria-labelledby="t-agenda">
            <h2 id="t-agenda" className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900"><CalendarClock className="size-4 text-primaria" aria-hidden /> Retornos pendentes</h2>
            <ul className="space-y-2">
              {agenda.map((i) => (
                <li key={i.id} className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 p-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{i.titulo}</p>
                    <p className="text-xs text-slate-500">{formatarDiaHora(i.quando)} · {i.responsavel?.nome ?? "—"}</p>
                  </div>
                  <form action={concluirItem}>
                    <input type="hidden" name="id" value={i.id} />
                    <button className="rounded-lg bg-white px-2 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50">Feito</button>
                  </form>
                </li>
              ))}
              {agenda.length === 0 ? <li className="text-sm text-slate-400">Nada pendente.</li> : null}
            </ul>
          </section>

          <section className="cartao p-5" aria-labelledby="t-neg">
            <h2 id="t-neg" className="mb-3 text-base font-semibold text-slate-900">Negociações</h2>
            <ul className="space-y-2">
              {negociacoes.map((n) => {
                const e = etapaPorId.get(n.etapa_id);
                return (
                  <li key={n.id} className="rounded-xl bg-slate-50 p-3">
                    <p className="text-sm font-medium text-slate-900">{n.titulo}</p>
                    <p className="text-xs text-slate-500">{e?.nome ?? "—"} · {tempoRelativo(n.criado_em)}{n.valor_estimado ? ` · ${formatarMoeda(Number(n.valor_estimado))}` : ""}</p>
                  </li>
                );
              })}
              {negociacoes.length === 0 ? <li className="text-sm text-slate-400">Nenhuma negociação.</li> : null}
            </ul>
            <Link href="/funil" className="mt-3 inline-block text-sm font-medium text-primaria hover:underline">Abrir o funil</Link>
          </section>

          <section className="cartao p-5" aria-labelledby="t-dados">
            <h2 id="t-dados" className="mb-3 text-base font-semibold text-slate-900">Dados</h2>
            <dl className="mb-4 grid grid-cols-[110px_1fr] gap-y-1.5 text-sm">
              <dt className="text-slate-500">CPF</dt><dd className="text-slate-800">{formatarCpf(c.cpf) || "—"}</dd>
              <dt className="text-slate-500">Nascimento</dt><dd className="text-slate-800">{formatarData(c.nascimento)}</dd>
              <dt className="text-slate-500">WhatsApp</dt><dd className="text-slate-800">{c.telefone ?? "—"}</dd>
              <dt className="text-slate-500">E-mail</dt><dd className="break-all text-slate-800">{c.email ?? "—"}</dd>
              <dt className="text-slate-500">Cidade</dt><dd className="text-slate-800">{c.cidade ?? "—"}</dd>
              <dt className="text-slate-500">Novidades</dt><dd className="text-slate-800">{c.aceita_novidades ? "Aceita" : "Não"}</dd>
            </dl>
            {c.observacoes ? <p className="mb-4 whitespace-pre-line rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{c.observacoes}</p> : null}
            <details id="editar" open={!!sp.editar} className="scroll-mt-24">
              <summary className="cursor-pointer text-sm font-semibold text-primaria">Editar ficha</summary>
              {c.origem !== "cadastro" ? (
                <p className="mt-2 text-xs text-slate-500">Este cliente veio do site: se ele fizer outra reserva, os dados da reserva atualizam a ficha.</p>
              ) : null}
              <FormAcao acao={editarCliente} botao="Salvar" className="mt-3 space-y-3" limparAoSalvar={false}>
                <input type="hidden" name="id" value={c.id} />
                <Campo rotulo="Nome *"><input name="nome" required defaultValue={c.nome} maxLength={150} className="campo" /></Campo>
                <Campo rotulo="CPF"><input name="cpf" defaultValue={c.cpf ?? ""} inputMode="numeric" maxLength={14} className="campo" /></Campo>
                <Campo rotulo="Nascimento"><input name="nascimento" type="date" defaultValue={c.nascimento ?? ""} className="campo" /></Campo>
                <Campo rotulo="WhatsApp"><input name="telefone" defaultValue={c.telefone ?? ""} maxLength={30} className="campo" /></Campo>
                <Campo rotulo="E-mail"><input name="email" type="email" defaultValue={c.email ?? ""} maxLength={150} className="campo" /></Campo>
                <Campo rotulo="Cidade"><input name="cidade" defaultValue={c.cidade ?? ""} maxLength={100} className="campo" /></Campo>
                <Campo rotulo="Observações"><textarea name="observacoes" rows={3} defaultValue={c.observacoes ?? ""} maxLength={2000} className="campo" /></Campo>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" name="aceita_novidades" defaultChecked={c.aceita_novidades} className="size-4" /> Aceita receber novidades
                </label>
              </FormAcao>
            </details>
            {podeJuntar ? <JuntarCom clienteId={c.id} criadoEm={criadoEm} opcoes={outrosClientes} /> : null}
          </section>
        </aside>
      </div>
    </>
  );
}
