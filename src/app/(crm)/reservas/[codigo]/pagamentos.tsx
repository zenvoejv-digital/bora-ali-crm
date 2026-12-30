"use client";

import { useRef, useState, useTransition } from "react";
import { CreditCard, Plus, Trash2 } from "lucide-react";
import { brl } from "@/lib/contrato";
import { formatarData } from "@/lib/formato";
import { FORMAS, gerarParcelas, hojeSP, MAX_PARCELAS, resumoPagamentos, somarMeses, dataValida, type Pagamento } from "@/lib/pagamentos";
import { lerValorDigitado } from "@/lib/valores-reserva";
import { excluirPagamento, marcarParcela, registrarPagamento } from "../pagamentos-actions";
import { mudarStatusReserva } from "../actions";
import { ParcelaRecebida } from "../parcela-recebida";

type Comprovante = { caminho: string; valor: number; em: string };
type Form = { id: string; forma: string; valor: string; em: string; parcelas: number; primeira: string; comprovante?: string };
const campo = (v: number) => v.toFixed(2).replace(".", ",");

/** O que já entrou, o que ainda vai entrar (parcelas do cartão) e o que falta combinar. */
export function Pagamentos({ codigo, status, total, lista, comprovantes, formaDaReserva, parcelasDaReserva, pode }: {
  codigo: string; status: string; total: number; lista: Pagamento[]; comprovantes: Comprovante[]; formaDaReserva: string; parcelasDaReserva: number; pode: boolean;
}) {
  const [form, setForm] = useState<Form | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [salvando, iniciar] = useTransition();
  const ref = useRef<HTMLFormElement>(null);
  const hoje = hojeSP();
  const r = resumoPagamentos(lista, total, hoje);
  const registrados = new Set(lista.map((p) => p.comprovante));
  const sugestoes = r.falta > 0 ? comprovantes.filter((c) => !registrados.has(c.caminho)) : [];

  function abrir(c?: Comprovante) {
    const em = c ? hojeSP(new Date(c.em)) : hoje;
    setMsg(null);
    setForm({
      id: crypto.randomUUID(), forma: lista.length || c === comprovantes[1] ? (/cr[eé]dito/i.test(formaDaReserva) ? "Cartão de crédito" : "Pix") : "Pix",
      // o valor lido pode ter centavos ou taxa a mais: nunca sugere mais do que falta
      valor: campo(c ? Math.min(c.valor, r.falta) : r.falta), em, parcelas: Math.min(MAX_PARCELAS, Math.max(1, parcelasDaReserva)), primeira: somarMeses(em, 1), comprovante: c?.caminho,
    });
    requestAnimationFrame(() => ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }
  function rodar(f: () => Promise<{ ok: boolean; mensagem: string }>, depois?: () => void) {
    setMsg(null);
    iniciar(async () => {
      const x = await f().catch(() => ({ ok: false, mensagem: "Sem conexão. Tente de novo." }));
      setMsg({ ok: x.ok, t: x.mensagem });
      if (x.ok) depois?.();
    });
  }

  const cartao = form?.forma === "Cartão de crédito";
  const valor = form ? lerValorDigitado(form.valor) : null;
  const previa = form && cartao && form.parcelas > 1 && valor && dataValida(form.primeira) ? gerarParcelas(valor, form.parcelas, form.primeira) : null;
  const pct = (v: number) => `${total > 0 ? Math.min(100, (v / total) * 100) : 0}%`;

  return (
    <section className="cartao p-5" aria-label="Pagamentos">
      <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-900"><CreditCard className="size-4" aria-hidden /> Pagamentos: o que entrou</h2>

      {lista.length ? (
        <>
          <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-emerald-50 px-1 py-2"><dt className="text-[11px] text-emerald-800">Já entrou</dt><dd className="text-sm font-bold text-emerald-900 sm:text-base">{brl(r.entrou)}</dd></div>
            <div className="rounded-lg bg-sky-50 px-1 py-2"><dt className="text-[11px] text-sky-800">Vai entrar</dt><dd className="text-sm font-bold text-sky-900 sm:text-base">{brl(r.aEntrar)}</dd></div>
            <div className={`rounded-lg px-1 py-2 ${r.falta > 0 ? "bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-500"}`}><dt className="text-[11px]">Falta pagar</dt><dd className="text-sm font-bold sm:text-base">{brl(r.falta)}</dd></div>
          </dl>
          <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden><span className="bg-emerald-500" style={{ width: pct(r.entrou) }} /><span className="bg-sky-300" style={{ width: pct(r.aEntrar) }} /></div>
          {r.atrasadas ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">{r.atrasadas} parcela{r.atrasadas === 1 ? "" : "s"} em atraso ({brl(r.valorAtrasado)}). Confira se caiu e toque em &quot;Recebi&quot;.</p> : null}

          <ul className="mt-3 space-y-2">
            {lista.map((p) => {
              const recebidas = p.parcelas?.filter((x) => x.recebida).length ?? 0;
              return (
                <li key={p.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">{brl(p.valor)} <span className="font-normal text-slate-600">· {p.forma}{p.parcelas ? ` em ${p.parcelas.length}x` : ""}</span></p>
                      <p className="text-xs text-slate-500">{formatarData(p.em)} · registrado por {p.por}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className={`selo ${!p.parcelas || recebidas === p.parcelas.length ? "bg-emerald-100 text-emerald-800" : "bg-sky-100 text-sky-800"}`}>{p.parcelas ? `${recebidas} de ${p.parcelas.length} recebidas` : "Recebido"}</span>
                      {pode ? <button type="button" disabled={salvando} aria-label={`Apagar o registro de ${brl(p.valor)}`} title="Apagar o registro" onClick={() => { if (window.confirm(`Apagar o registro de ${brl(p.valor)}? O comprovante continua guardado.`)) rodar(() => excluirPagamento(codigo, p.id)); }} className="rounded p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" aria-hidden /></button> : null}
                    </div>
                  </div>
                  {p.parcelas ? (
                    <details className="group mt-2" open={recebidas < p.parcelas.length}>
                      <summary className="cursor-pointer text-xs font-medium text-primaria">Parcelas</summary>
                      <ul className="mt-1 divide-y divide-slate-100">
                        {p.parcelas.map((x) => (
                          <li key={x.n} className="flex items-center justify-between gap-2 py-1.5">
                            <span className="text-xs text-slate-700">
                              <b>{x.n}ª</b> · {brl(x.valor)}<br />
                              <span className={x.recebida ? "text-emerald-700" : x.vence < hoje ? "font-semibold text-red-700" : "text-slate-500"}>{x.recebida ? `recebida em ${formatarData(x.recebida)}` : `${x.vence < hoje ? "atrasada, era" : "prevista"} ${formatarData(x.vence)}`}</span>
                            </span>
                            {pode ? <ParcelaRecebida codigo={codigo} pagamento={p.id} n={x.n} recebida={!!x.recebida} /> : null}
                          </li>
                        ))}
                      </ul>
                      {pode && recebidas < p.parcelas.length ? <button type="button" disabled={salvando} onClick={() => { if (window.confirm("O valor do cartão já caiu todo na conta? Todas as parcelas ficam como recebidas.")) rodar(() => marcarParcela(codigo, p.id, "todas", true)); }} className="mt-1 text-xs font-semibold text-primaria hover:underline disabled:opacity-60">O cartão já caiu todo: marcar todas</button> : null}
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      ) : <p className="text-sm text-slate-500">Nenhum pagamento registrado aqui ainda. Registre cada valor que entrou; no cartão parcelado, o CRM monta as parcelas para você acompanhar.</p>}

      {pode && sugestoes.length && !form ? (
        <div className="mt-3 rounded-xl bg-sky-50 p-3">
          <p className="text-xs font-semibold text-sky-900">Comprovantes que ainda não foram registrados:</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {sugestoes.map((c) => <button key={c.caminho} type="button" onClick={() => abrir(c)} className="botao-secundario px-3 py-2 text-xs"><Plus className="size-3.5" aria-hidden /> Registrar {brl(c.valor)} ({formatarData(c.em)})</button>)}
          </div>
        </div>
      ) : null}

      {pode && !form && r.falta > 0 ? <button type="button" onClick={() => abrir()} className="botao-secundario mt-3"><Plus className="size-4" aria-hidden /> Registrar pagamento</button> : null}

      {form ? (
        <form ref={ref} className="mt-3 space-y-3 rounded-xl p-3 ring-1 ring-slate-300" onSubmit={(e) => { e.preventDefault(); rodar(() => registrarPagamento(codigo, form), () => setForm(null)); }}>
          <div className="grid grid-cols-2 gap-3">
            <label className="col-span-2 block text-xs font-semibold text-slate-600 sm:col-span-1">Como pagou
              <select className="campo mt-1" value={form.forma} onChange={(e) => setForm({ ...form, forma: e.target.value })}>{FORMAS.map((f) => <option key={f}>{f}</option>)}</select>
            </label>
            <label className="block text-xs font-semibold text-slate-600">Valor (R$)
              <input className="campo mt-1" inputMode="decimal" value={form.valor} aria-invalid={!valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} />
            </label>
            <label className="block text-xs font-semibold text-slate-600">Data
              <input type="date" className="campo mt-1" required max={hoje} value={form.em} onChange={(e) => setForm({ ...form, em: e.target.value, ...(dataValida(e.target.value) ? { primeira: somarMeses(e.target.value, 1) } : {}) })} />
            </label>
            {cartao ? (
              <label className="block text-xs font-semibold text-slate-600">Parcelas
                <select className="campo mt-1" value={form.parcelas} onChange={(e) => setForm({ ...form, parcelas: Number(e.target.value) })}>{Array.from({ length: MAX_PARCELAS }, (_, i) => <option key={i} value={i + 1}>{i ? `${i + 1}x` : "À vista (1x)"}</option>)}</select>
              </label>
            ) : null}
            {cartao && form.parcelas > 1 ? (
              <label className="block text-xs font-semibold text-slate-600">1ª parcela cai em
                <input type="date" className="campo mt-1" required min={form.em} value={form.primeira} onChange={(e) => setForm({ ...form, primeira: e.target.value })} />
              </label>
            ) : null}
          </div>
          {previa ? <p className="text-xs text-slate-600">{previa.length}x de {brl(previa.at(-1)!.valor)}{previa[0].valor !== previa.at(-1)!.valor ? ` (a 1ª de ${brl(previa[0].valor)})` : ""}, de {formatarData(previa[0].vence)} até {formatarData(previa.at(-1)!.vence)}.</p> : null}
          {valor && valor > r.falta + 0.05 ? <p className="text-xs font-medium text-amber-700">Passa do que falta pagar ({brl(r.falta)}). Se tiver taxa do cartão, registre sem a taxa.</p> : null}
          <div className="flex flex-wrap gap-2">
            <button className="botao-primario" disabled={salvando || !valor}>{salvando ? "Salvando…" : "Salvar pagamento"}</button>
            <button type="button" className="botao-secundario" onClick={() => setForm(null)}>Cancelar</button>
          </div>
        </form>
      ) : null}

      {pode && lista.length && r.falta <= 0 && ["Aguardando sinal", "Sinal pago"].includes(status) ? (
        <div className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900">
          <p>O valor total está coberto pelos pagamentos registrados.</p>
          <button type="button" disabled={salvando} onClick={() => rodar(() => mudarStatusReserva(codigo, "Pago"))} className="botao-primario mt-2">Marcar a reserva como Pago</button>
        </div>
      ) : null}
      {msg ? <p role="status" className={`mt-2 text-xs font-semibold ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.t}</p> : null}
    </section>
  );
}
