import type { Metadata } from "next";
import Link from "@/components/link";
import { conferirSoma, situacaoSemComprovante, TITULO_PARTE, valorDaParte, type Parte } from "@/lib/comprovante";
import { notFound } from "next/navigation";
import { ArrowLeft, Baby, ExternalLink, FileSignature, MessageCircle, Printer, Receipt } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { chaveDaReserva, linhasDaReserva, viagemDa, type ComprovanteGuardado } from "@/lib/reserva-servidor";
import { brl, fmtDataHoraSP, fmtDataSP, lerDataBr, linkContratoSite, numeroBr, quitarAte } from "@/lib/contrato";
import { autorizacoesDaReserva } from "@/lib/autorizacao";
import { destinatario, linksPagoNaLoja, linkCobrarVencida, linkWa, mensagemAutorizacao, mensagemCobrarRestante, mensagemCobrarSinal, mensagemCobrarTotal, mensagemConfirmacao, telWa } from "@/lib/mensagens-reserva";
import { BotaoCobrar, BotaoContrato } from "../cobranca";
import { cobradoEm } from "@/lib/trava-envio";
import { AvisoAniversario, SeloAniversario } from "@/components/selo-aniversario";
import { descontosDaReserva } from "@/lib/desconto-aniversario";
import { ExcluirComprovante } from "../excluir-comprovante";
import { EditarValores } from "../editar-valores";
import { Pagamentos } from "./pagamentos";
import { lerPagamentos, restanteAPagar } from "@/lib/pagamentos";
import { EditarPassageiro } from "./editar-passageiro";
import { mesesAte, textoIdade } from "@/lib/menores";
import { StatusReservaSelect } from "../status-reserva";
import { AcoesPagamento } from "../acoes-pagamento";
import { linkDrive, prazoDeQuitar, textoPrazoQuitar } from "@/lib/reservas";
import { AnexarComprovante, AutorizacaoEntregue, CopiarLink, EscolhaAutorizacao, PixConferido } from "./partes";

export const metadata: Metadata = { title: "Reserva" };

const COR: Record<string, string> = {
  "Aguardando sinal": "bg-amber-100 text-amber-800",
  "Sinal pago": "bg-sky-100 text-sky-800",
  Pago: "bg-emerald-100 text-emerald-800",
  "Prazo vencido": "bg-red-100 text-red-800",
  Cancelada: "bg-slate-200 text-slate-600",
};
const CRM = "https://crm.boraaliexcursoes.com.br";

const CAMPOS_CONTRATANTE = [
  "CPF", "RG", "Nascimento", "Idade", "Telefone", "E-mail", "Endereço", "Embarque",
  "Emergência (nome)", "Emergência (tel.)", "Necessidades / saúde", "Observações",
  "Responsável (nome)", "Responsável é", "Responsável (CPF)", "Responsável (RG)", "Responsável (telefone)", "Responsável (e-mail)", "Autorização do menor",
  "Aceita novidades", "WhatsApp que recebeu",
];
const CAMPOS_ACOMPANHANTE = [
  "CPF", "RG", "Nascimento", "Idade", "Embarque", "Responsável (nome)", "Responsável é", "Responsável (CPF)", "Responsável (RG)", "Responsável (telefone)", "Responsável (e-mail)",
  "Autorização do menor",
];
const ROTULO_CAMPO: Record<string, string> = {
  "Emergência (nome)": "Contato de emergência",
  "Emergência (tel.)": "Telefone de emergência",
  "WhatsApp que recebeu": "Atendente escolhido",
  Idade: "Idade (hoje)",
};

export default async function ReservaPage({ params }: PageProps<"/reservas/[codigo]">) {
  const perfil = await exigirModulo("reservas");
  const gestao = perfil.papel !== "vendedor";
  const codigo = decodeURIComponent((await params).codigo).toUpperCase();
  if (!/^BA-[A-Z0-9]{4,8}$/.test(codigo)) notFound();
  // a equipe precisa enxergar a reserva (RLS) antes de o servidor ler os documentos
  const supabase = await createClient();
  const { data: vis } = await supabase.from("reservas").select("id").eq("codigo", codigo).limit(1);
  const admin = createAdminClient();
  if (!vis?.length || !admin) notFound();

  const linhas = await linhasDaReserva(admin, codigo);
  const c = linhas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  if (!c) notFound();
  const d = c.dados;
  const [k, { viagem, dia }] = await Promise.all([chaveDaReserva(admin, linhas), viagemDa(admin, c.viagem_id)]);
  const status = c.status ?? "";
  const pago = status === "Sinal pago" || status === "Pago";
  const total = numeroBr(d["Total da reserva"]) || numeroBr(c.total_reserva);
  const sinal = numeroBr(d["Sinal (50%)"]);
  const quitar = quitarAte(d);
  const cobrado = cobradoEm(d, status);
  const prazoSinal = String(d._crm_prazo ?? "") ? new Date(String(d._crm_prazo)) : lerDataBr(d["Prazo do sinal"]);
  const comprovantes = (Array.isArray(d._crm_comprovantes) ? d._crm_comprovantes : []) as ComprovanteGuardado[];
  const pagamentos = lerPagamentos(d);
  const somaFecha = conferirSoma(comprovantes, total);
  const registrados = new Set(pagamentos.map((p) => p.comprovante));
  const falta = restanteAPagar(d, total, sinal);
  const comprovanteDaPlanilha = linkDrive(String(d._comprovante_url ?? ""));
  const contratoEm = String(d._crm_contrato_em ?? "") ? new Date(String(d._crm_contrato_em)) : lerDataBr(d["Contrato assinado em"]);
  const linkCt = k ? linkContratoSite(codigo, k) : "";
  const conf = pago ? mensagemConfirmacao(linhas, k) : null;
  const menores = autorizacoesDaReserva(linhas, dia);
  const aniversariantes = descontosDaReserva(linhas, viagem?.valor);
  const para = destinatario(c);
  const tel = para.tel;
  const q = (extra = "") => `c=${encodeURIComponent(codigo)}&k=${encodeURIComponent(k)}${extra}`;

  return (
    <>
      <Link href="/reservas" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-primaria">
        <ArrowLeft className="size-4" aria-hidden /> Reservas
      </Link>
      <CabecalhoPagina
        titulo={`${String(d.Nome ?? c.nome ?? "")} · ${codigo}`}
        descricao={`${String(d.Destino ?? "")} · ${String(d.Data ?? "")}${dia ? ` (${dia})` : ""} · embarque ${String(d.Embarque ?? "—")} · ${linhas.filter((l) => l.status !== "Cancelada").length} passageiro(s)`}
        acoes={
          tel ? (
            <a href={`https://wa.me/${tel}`} target="_blank" rel="noopener noreferrer" className="botao-secundario">
              <MessageCircle className="size-4" aria-hidden /> WhatsApp
            </a>
          ) : null
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          <section className="cartao p-5" aria-label="Situação">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">Situação</p>
                {gestao ? <StatusReservaSelect codigo={codigo} status={status} cor={COR[status] ?? "bg-slate-100 text-slate-700"} /> : <span className={`selo ${COR[status] ?? ""}`}>{status}</span>}
              </div>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-5">
                <div><dt className="text-xs text-slate-500">Total</dt><dd className="font-semibold">{brl(total)}</dd></div>
                <div><dt className="text-xs text-slate-500">Sinal</dt><dd className="font-semibold">{brl(sinal)}</dd></div>
                {status === "Sinal pago" ? <div><dt className="text-xs text-slate-500">Falta pagar</dt><dd className="font-semibold text-amber-700">{brl(falta)}</dd></div> : null}
                <div><dt className="text-xs text-slate-500">Pagamento</dt><dd>{String(d.Pagamento ?? "—")}{Number(String(d.Parcelas ?? "").replace(/\D/g, "")) > 1 ? ` em ${String(d.Parcelas).replace(/\D/g, "")}x` : ""}{String(d["Pagar agora"] ?? "").startsWith("Valor total") ? " · quitar já" : ""}</dd></div>
                <div>
                  <dt className="text-xs text-slate-500">{status === "Aguardando sinal" ? "Prazo do sinal" : "Quitar até"}</dt>
                  <dd>{status === "Aguardando sinal" ? (prazoSinal ? fmtDataHoraSP(prazoSinal) : "—") : status === "Pago" ? "Quitado" : quitar ? fmtDataSP(quitar) : "—"}</dd>
                  {status === "Sinal pago" ? (() => { const pz = textoPrazoQuitar(prazoDeQuitar(status, d as Record<string, string>, total).diasParaQuitar); return <dd className={`text-xs font-semibold ${pz.cor}`}>{pz.texto}</dd>; })() : null}
                </div>
              </dl>
            </div>
            <AvisoAniversario descontos={aniversariantes} />
            {["Prazo vencido", "Aguardando sinal", "Sinal pago"].includes(status) ? (
              <AcoesPagamento
                codigo={codigo}
                status={status}
                podeMudar={gestao}
                decidir={d._crm_decidir === "gestor" ? "gestor" : ""}
                decidirTexto={String(d._crm_decidir_texto ?? "")}
                cobradoEm={cobrado}
                cobrarVencida={linkCobrarVencida(status, linhas)}
                pagoNaLoja={d._crm_origem === "loja" ? linksPagoNaLoja(status, linhas) : undefined}
              />
            ) : null}
            {String(d["Observações"] ?? "") ? <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{String(d["Observações"])}</p> : null}
            <div className="mt-4 flex flex-wrap gap-2">
              {conf?.tel && !contratoEm ? (
                <BotaoContrato codigo={codigo} link={linkWa(conf.tel, conf.texto)} enviadoEm={String(d._crm_contrato_enviado_em ?? "")} rotulo="Mandar confirmação + contrato" grande />
              ) : conf?.tel ? (
                <a href={linkWa(conf.tel, conf.texto)} target="_blank" rel="noopener noreferrer" className="botao-primario">
                  <MessageCircle className="size-4" aria-hidden /> Mandar confirmação
                </a>
              ) : null}
              {status === "Sinal pago" && tel && falta > 0 ? (
                <BotaoCobrar codigo={codigo} status={status} cobradoEm={cobrado} tipo="restante" href={linkWa(tel, mensagemCobrarRestante(c, quitar, k, linhas))} className="botao-secundario">
                  Cobrar restante
                </BotaoCobrar>
              ) : null}
              {["Aguardando sinal", "Prazo vencido"].includes(status) && tel && !/^Valor total/.test(String(d["Pagar agora"] ?? "")) ? (
                <BotaoCobrar codigo={codigo} status={status} cobradoEm={cobrado} tipo="sinal" href={linkWa(tel, mensagemCobrarSinal(c, k, linhas))} className="botao-secundario">
                  Cobrar sinal
                </BotaoCobrar>
              ) : null}
              {["Aguardando sinal", "Prazo vencido"].includes(status) && tel ? (
                <BotaoCobrar codigo={codigo} status={status} cobradoEm={cobrado} tipo="total" href={linkWa(tel, mensagemCobrarTotal(c, k, linhas))} className="botao-secundario">
                  Cobrar valor inteiro
                </BotaoCobrar>
              ) : null}
            </div>
          </section>

          {status !== "Cancelada" || pagamentos.length ? (
            <Pagamentos
              codigo={codigo} status={status} total={total} lista={pagamentos} pode={gestao}
              formaDaReserva={String(d.Pagamento ?? "")} parcelasDaReserva={Number(String(d.Parcelas ?? "").replace(/\D/g, "")) || 1}
              comprovantes={comprovantes.filter((x) => Number(x.valor) > 0).map((x) => ({ caminho: x.caminho, valor: Number(x.valor), em: x.em }))}
            />
          ) : null}

          <section className="cartao p-5" aria-label="Passageiros e dados cadastrados">
            <h2 className="mb-1 text-sm font-semibold text-slate-900">Passageiros e dados cadastrados</h2>
            <p className="mb-3 text-xs text-slate-500">Tudo o que o cliente preencheu no site fica guardado aqui. Toque no nome para ver os dados.</p>
            {gestao ? <EditarValores codigo={codigo} passageiros={linhas.filter((l) => l.status !== "Cancelada").map((l) => ({ ordem: l.ordem, nome: String(l.dados.Nome ?? l.nome ?? ""), valor: numeroBr(l.dados["Valor do passageiro"]) }))} /> : null}
            <ul className="divide-y divide-slate-100 text-sm">
              {linhas.map((l, n) => {
                const dl = l.dados as Record<string, unknown>;
                const contratante = /^Contratante/.test(l.tipo ?? "");
                const campos = (contratante ? CAMPOS_CONTRATANTE : CAMPOS_ACOMPANHANTE)
                  .map((k) => [k, String(dl[k] ?? "").trim()] as const)
                  .filter(([, v]) => v && v !== "R$ 0,00");
                return (
                  <li key={l.id} className={l.status === "Cancelada" ? "text-slate-400 line-through" : ""}>
                    <details open={n === 0} className="group py-2">
                      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                        <span><b className="font-medium text-slate-900">{String(dl.Nome ?? l.nome ?? "")}</b> <span className="text-xs text-slate-500">· {contratante ? "contratante" : "acompanhante"}{String(dl.Nascimento ?? "") ? ` · nasc. ${String(dl.Nascimento)}` : ""}</span></span>
                        <span className="text-xs text-slate-500">{String(dl.Embarque ?? "")} · {brl(numeroBr(dl["Valor do passageiro"]))} <SeloAniversario descontos={aniversariantes.filter((x) => x.ordem === l.ordem)} className="ml-1" /> <span className="ml-1 text-orange-700 group-open:hidden">ver dados</span></span>
                      </summary>
                      {campos.length ? (
                        <dl className="mt-2 grid gap-x-4 gap-y-1.5 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-2">
                          {campos.map(([k, v]) => (
                            <div key={k} className={k === "Endereço" || k === "Necessidades / saúde" || k === "Observações" ? "sm:col-span-2" : ""}>
                              <dt className="text-slate-500">{ROTULO_CAMPO[k] ?? k}</dt>
                              <dd className="whitespace-pre-line break-words font-medium text-slate-900">{v}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : <p className="mt-2 text-xs text-slate-500">Sem outros dados cadastrados.</p>}
                      <EditarPassageiro codigo={codigo} ordem={l.ordem} contratante={contratante} dados={Object.fromEntries(Object.entries(dl).map(([k, x]) => [k, String(x ?? "")]))} />
                    </details>
                  </li>
                );
              })}
            </ul>
          </section>

          {menores.length ? (
            <section className="cartao p-5" aria-label="Menores de idade">
              <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-slate-900"><Baby className="size-4" aria-hidden /> Menores de idade</h2>
              <p className="mb-3 text-xs text-slate-500">A autorização só é pedida quando é necessária. Você pode mudar em cada menor.</p>
              <ul className="space-y-3">
                {menores.map((m) => {
                  const linkAut = `${CRM}/documento/autorizacao?${q(`&o=${m.ordem}`)}`;
                  const telResp = telWa(linhas.find((l) => l.ordem === m.ordem)?.dados["Responsável (telefone)"]) || tel;
                  return (
                    <li key={m.ordem} className="rounded-xl bg-slate-50 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium text-slate-900">{m.nome} <span className="text-xs font-normal text-slate-500">· {textoIdade(m.idade, m.idade === 0 ? mesesAte(String(linhas.find((l) => l.ordem === m.ordem)?.dados.Nascimento ?? ""), String(d.Data ?? "")) : null)} na viagem</span></p>
                        <span className={`selo ${m.exigir ? (m.pendente.length ? "bg-red-100 text-red-800" : m.entregue ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800") : "bg-slate-200 text-slate-600"}`}>
                          {m.exigir ? (m.pendente.length ? "Faltam dados" : m.entregue ? "Autorização entregue" : "Autorização a entregar") : "Sem autorização"}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{m.motivo}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <EscolhaAutorizacao codigo={codigo} ordem={m.ordem} escolha={m.escolhaDoGestor} pode={gestao} />
                        {m.exigir && !m.pendente.length ? (
                          <>
                            <a href={`/documento/autorizacao?${q(`&o=${m.ordem}`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primaria hover:underline">
                              <Printer className="size-3.5" aria-hidden /> Imprimir
                            </a>
                            {telResp ? (
                              <a href={linkWa(telResp, mensagemAutorizacao(m.nome, m.quemAssina, linkAut))} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primaria hover:underline">
                                <MessageCircle className="size-3.5" aria-hidden /> Mandar para {m.quemAssina.split(" ")[0] || "o responsável"}
                              </a>
                            ) : null}
                            <AutorizacaoEntregue codigo={codigo} ordem={m.ordem} entregue={m.entregue} />
                          </>
                        ) : null}
                      </div>
                      {m.exigir && m.pendente.length ? <p className="mt-2 text-xs text-red-700">Falta: {m.pendente.join(", ")}. Peça ao cliente e complete na ficha.</p> : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="space-y-6">
          <section className="cartao p-5" aria-label="Comprovantes">
            <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-900"><Receipt className="size-4" aria-hidden /> Comprovantes</h2>
            {(() => {
              const quitaJa = String(d["Pagar agora"] ?? "").startsWith("Valor total");
              // comprovante antigo (sem parte): o 1º é do sinal (ou do total, se quitou já); os seguintes, do restante
              const comParte = comprovantes.map((x, i) => ({ x, i, parte: (x.parte ?? (i === 0 ? (quitaJa ? "total" : "sinal") : "restante")) as Parte }));
              const grupos: { parte: Parte; itens: typeof comParte }[] = (["sinal", "total", "restante"] as Parte[])
                .map((parte) => ({ parte, itens: comParte.filter((y) => y.parte === parte) }))
                .filter((g) => g.itens.length || (g.parte === "sinal" && !quitaJa) || (g.parte === "total" && quitaJa) || (g.parte === "restante" && !quitaJa && status !== "Aguardando sinal" && status !== "Prazo vencido"));
              const restanteConferido = d._crm_restante_conferido === true;
              const sinalConferido = d._crm_pix_conferido === true || d["Pix conferido"] === true || String(d["Pix conferido"]).toUpperCase() === "TRUE";
              return (
                <div className="mb-3 space-y-4">
                  {grupos.map((g) => (
                    <div key={g.parte} className="rounded-xl border border-slate-200 p-3">
                      <div className="mb-2 flex items-baseline justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-800">{TITULO_PARTE[g.parte]}</h3>
                        <span className="text-xs font-semibold text-slate-500">{brl(valorDaParte(g.parte, sinal, total))}{g.parte === "restante" && quitar && status === "Sinal pago" ? ` · até ${fmtDataSP(quitar)}` : ""}</span>
                      </div>
                      {g.itens.length ? (
                        <ul className="space-y-2 text-sm">
                          {g.itens.map(({ x, i }) => (
                            <li key={x.caminho} className="rounded-lg bg-slate-50 px-3 py-2">
                              <a href={`/documento/comprovante?${q(`&i=${i}`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primaria hover:underline">
                                Abrir comprovante <ExternalLink className="size-3" aria-hidden />
                              </a>
                              <p className="text-xs text-slate-500">{fmtDataHoraSP(new Date(x.em))} · {x.por}</p>
                              {registrados.has(x.caminho) ? <p className="text-xs font-medium text-emerald-700">✓ Registrado em Pagamentos{x.valor ? ` · valor lido ${brl(Number(x.valor))}` : ""}</p> :
                              (() => {
                                const t = somaFecha && !x.leitura.startsWith("✓") ? `${x.valor ? `Valor lido ${brl(Number(x.valor))}. ` : ""}${somaFecha}` : x.leitura;
                                return <p className={`text-xs ${t.includes("✓") ? "text-emerald-700" : t.startsWith("⚠") ? "text-amber-700" : "text-slate-500"}`}>{t}</p>;
                              })()}
                              {gestao ? <div className="mt-1.5"><ExcluirComprovante codigo={codigo} caminho={x.caminho} status={status} voltarPara={situacaoSemComprovante(comprovantes, x.caminho, status)} /></div> : null}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-slate-500">{g.parte === "restante" ? (status === "Pago" ? "Quitado sem comprovante do restante no CRM." : "Ainda não pago. O cliente pode pagar e anexar pelo site (link no \"Lembrar do restante\").") : "Nenhum comprovante ainda."}</p>
                      )}
                      {g.itens.length ? (
                        <div className="mt-2">
                          <PixConferido key={g.itens.map((y) => y.x.caminho).join()} codigo={codigo} conferido={g.parte === "restante" ? restanteConferido : sinalConferido} pode={gestao} parte={g.parte === "restante" ? "restante" : "sinal"} rotulo={`${TITULO_PARTE[g.parte]} conferido no Bradesco`} />
                        </div>
                      ) : null}
                    </div>
                  ))}
                  {comprovanteDaPlanilha ? (
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                      <a href={comprovanteDaPlanilha} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primaria hover:underline">Comprovante (pasta do Drive) <ExternalLink className="size-3" aria-hidden /></a>
                      {String(d._comprovante_leitura ?? "") ? <p className="text-xs text-slate-500">{String(d._comprovante_leitura)}</p> : null}
                      {gestao ? <div className="mt-1.5"><ExcluirComprovante codigo={codigo} caminho="" status={status} voltarPara="" /></div> : null}
                    </div>
                  ) : null}
                </div>
              );
            })()}
            <AnexarComprovante codigo={codigo} sugestao={status === "Sinal pago" || status === "Pago" ? "restante" : String(d["Pagar agora"] ?? "").startsWith("Valor total") ? "total" : "sinal"} />
          </section>

          <section className="cartao p-5" aria-label="Sobre a viagem">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Sobre a viagem</h2>
              {viagem ? <Link href={`/pacotes/${encodeURIComponent(viagem.id)}`} className="text-xs font-medium text-primaria hover:underline">{gestao ? "Editar" : "Ver viagem"}</Link> : null}
            </div>
            {viagem?.descricao ? <p className="whitespace-pre-line text-sm text-slate-700">{viagem.descricao}</p> : <p className="text-sm text-slate-500">{viagem ? "Ainda sem texto. " + (gestao ? "Toque em Editar para escrever (aparece no site)." : "") : "Viagem não encontrada na agenda."}</p>}
            {viagem?.horario_saida || viagem?.horario_retorno ? (
              <p className="mt-2 text-xs text-slate-500">{[viagem.horario_saida ? `Saída: ${viagem.horario_saida}` : "", viagem.horario_retorno ? `Retorno: ${viagem.horario_retorno}` : ""].filter(Boolean).join(" · ")}</p>
            ) : null}
          </section>

          <section className="cartao p-5" aria-label="Contrato">
            <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-900"><FileSignature className="size-4" aria-hidden /> Contrato</h2>
            {contratoEm ? (
              <>
                <p className="text-sm text-emerald-700">Assinado em {fmtDataHoraSP(contratoEm)}{String(d._crm_contrato_nome ?? "") ? ` por ${String(d._crm_contrato_nome)}` : ""}.</p>
                <a href={`/documento/contrato?${q()}`} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primaria hover:underline">
                  Ver contrato assinado <ExternalLink className="size-3" aria-hidden />
                </a>
              </>
            ) : pago ? (
              <>
                <p className="text-sm text-amber-700">Aguardando a assinatura do cliente.</p>
                {linkCt ? <div className="mt-2 flex flex-wrap gap-2"><CopiarLink texto={linkCt} rotulo="Copiar link do contrato" /><a href={linkCt} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">Ver como o cliente vê <ExternalLink className="size-3" aria-hidden /></a></div> : null}
              </>
            ) : (
              <p className="text-sm text-slate-500">O contrato libera para o cliente assim que o sinal for pago.</p>
            )}
          </section>
          {viagem ? (
            <p className="text-xs text-slate-500">
              Viagem: <Link href={`/pacotes/${encodeURIComponent(viagem.id)}`} className="text-primaria hover:underline">{viagem.destino}</Link> ·{" "}
              <Link href={`/pacotes/${encodeURIComponent(viagem.id)}/embarque`} className="text-primaria hover:underline">lista de embarque</Link>
            </p>
          ) : null}
        </aside>
      </div>
    </>
  );
}
