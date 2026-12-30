"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Save, Trash2, UserCheck } from "lucide-react";
import { Campo } from "@/components/form-acao";
import { cpfValido, diagnosticoCpf, formatarCpf } from "@/lib/cpf";
import { aplicarCadastro, type Preenchidos } from "@/lib/preencher-cadastro";
import type { RefazerInicial } from "@/lib/refazer-reserva";
import type { FaixaCrianca } from "@/lib/viagens";
import { idadeHoje, precoPassageiro, soValorTotal } from "@/lib/preco-passageiro";
import { buscarCadastroLoja, criarReservaLoja } from "../actions";
import { formatoNumero } from "@/lib/intl";

export type ViagemLoja = {
  id: string; destino: string; data: string; dia: string; valor: number; dataIda?: string;
  criancas?: { isentaAte: number | null; faixas: FaixaCrianca[]; aviso: string };
  embarques: string[]; restam: number | null; vagas: number | null;
};

type AvisoCadastro = { texto: string; achou: boolean };
const SEM_AVISO: AvisoCadastro = { texto: "", achou: false };
type Acomp = { nome: string; cpf: string; rg: string; nasc: string; valor: string; editado: boolean; auto: Preenchidos; aviso: AvisoCadastro };
const vazioAcomp = (): Acomp => ({ nome: "", cpf: "", rg: "", nasc: "", valor: "", editado: false, auto: {}, aviso: SEM_AVISO });

const brl = (n: number) => formatoNumero("pt-BR", { style: "currency", currency: "BRL" }).format(n);
const numero = (s: string) => Number(String(s).replace(/\./g, "").replace(",", ".")) || 0;
const dataBr = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");
function tel(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
const cepFmt = (v: string) => { const d = v.replace(/\D/g, "").slice(0, 8); return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d; };
/** "Salto · Rodoviária · Rua … · 05:00" → "Salto · Rodoviária" (o que a reserva guarda) */
/** prazo do sinal: 24 horas a partir de agora (fora da renderização) */
function prazo24hIso() { return new Date(Date.now() + 24 * 3600_000).toISOString(); }
const pontoDe = (e: string) => e.split("·").map((x) => x.trim()).filter(Boolean).slice(0, 2).join(" · ");

/** Avisa CPF digitado errado (completo, mas que não confere). */
const dicaCpf = (cpf: string) => (diagnosticoCpf(cpf).estado === "invalido" ? "Este CPF não confere. Veja se algum número está errado." : "");

function Aviso({ texto, achou }: AvisoCadastro) {
  if (!texto) return null;
  return (
    <p role="status" className={`mb-3 flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm ${achou ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>
      {achou ? <UserCheck className="size-4 shrink-0" aria-hidden /> : null} {texto}
    </p>
  );
}

export function FormReservaLoja({ viagens, refazer = null }: { viagens: ViagemLoja[]; refazer?: RefazerInicial | null }) {
  const router = useRouter();
  const [salvando, iniciar] = useTransition();
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(SEM_AVISO);
  const [viagemId, setViagemId] = useState(() => (viagens.some((x) => x.id === refazer?.viagemId) ? refazer!.viagemId : ""));
  const [f, setF] = useState({
    nome: "", cpf: refazer?.cpf ?? "", rg: "", nasc: "", tel: "", email: "", cep: "", rua: "", num: "", comp: "", bairro: "", cidade: "",
    embarque: "", emgNome: "", emgTel: "", valor: "", valorEditado: false, saude: "", obs: "", novidades: true,
    forma: "Pix", parcelas: 1, quitar: false,
  });
  // o que está na tela agora e o que veio do cadastro (a busca responde depois de o gestor continuar digitando)
  const atual = useRef(f);
  const autoC = useRef<Preenchidos>({});
  useEffect(() => { atual.current = f; }, [f]);
  const [acomps, setAcomps] = useState<Acomp[]>([]);
  const v = viagens.find((x) => x.id === viagemId);
  const set = (k: keyof typeof f, val: string | boolean | number) => setF((o) => ({ ...o, [k]: val }));

  const soTotal = v ? soValorTotal(v) : false;
  const quitar = soTotal || f.quitar;
  const precoC = v ? precoPassageiro(v, f.nasc) : null;
  const valorC = f.valorEditado ? numero(f.valor) : precoC?.valor ?? 0;
  const precos = acomps.map((a) => (v ? precoPassageiro(v, a.nasc) : null));
  const valores = acomps.map((a, i) => (a.editado ? numero(a.valor) : precos[i]?.valor ?? 0));
  // desconto de aniversariante dado (contratante ou acompanhante): a reserva é paga somente no Pix
  const comNiver = (p: typeof precoC, valor: number) => !!p?.niver && valor <= p.valor + 0.01;
  const soPix = comNiver(precoC, valorC) || precos.some((p, i) => comNiver(p, valores[i]));
  const forma = soPix ? "Pix" : f.forma;
  const total = Math.round((valorC + valores.reduce((s, x) => s + x, 0)) * 100) / 100;
  const pax = 1 + acomps.length;
  // criança de colo (isenta e sem valor) não usa vaga
  const deColo = precos.filter((p, i) => p?.isento && !(valores[i] > 0)).length;
  const faltaVaga = v && v.restam != null && pax - deColo > v.restam;

  /** CPF completo identifica o cliente sozinho; pelo RG ainda precisa do nascimento. */
  async function buscar(doc: string, nasc: string, onde: "c" | number) {
    const porCpf = cpfValido(doc);
    if (!porCpf && (!/^\d{4}-\d{2}-\d{2}$/.test(nasc) || doc.replace(/[^0-9A-Za-z]/g, "").length < 5)) return;
    const avisar = (texto: string, achou = false) =>
      onde === "c" ? setAviso({ texto, achou }) : setAcomps((l) => l.map((a, i) => (i === onde ? { ...a, aviso: { texto, achou } } : a)));
    avisar("Procurando cadastro…");
    let d: Record<string, string> | null;
    try {
      d = await buscarCadastroLoja(doc, nasc);
    } catch {
      return avisar("Sem conexão para procurar o cadastro. Preencha à mão.");
    }
    // a resposta só vale se o documento na tela ainda for o mesmo
    const mesmo = (x: { cpf: string; rg: string }) => (porCpf ? x.cpf : x.rg) === doc;
    const aviso = d
      ? { texto: `Cliente encontrado: ${d.nome}. Dados preenchidos, confira antes de salvar.`, achou: true }
      : { texto: porCpf ? "CPF ainda sem cadastro. Preencha os dados." : "", achou: false };
    if (onde === "c") {
      const cad = d && {
        nome: d.nome, cpf: d.cpf ? formatarCpf(d.cpf) : "", rg: d.rg, nasc: d.nascimento, tel: d.telefone ? tel(d.telefone) : "", email: d.email,
        cep: d.cep ? cepFmt(d.cep) : "", rua: d.rua, num: d.numero, comp: d.complemento, bairro: d.bairro, cidade: d.cidade,
        emgNome: d.emgNome, emgTel: d.emgTel ? tel(d.emgTel) : "", embarque: v?.embarques.some((e) => pontoDe(e) === d.embarque) ? d.embarque : "",
      };
      if (!mesmo(atual.current)) return;
      const r = aplicarCadastro(atual.current, autoC.current, cad);
      autoC.current = r.auto;
      setF(r.form);
      setAviso(aviso);
    } else {
      const cad = d && { nome: d.nome, cpf: d.cpf ? formatarCpf(d.cpf) : "", rg: d.rg, nasc: d.nascimento };
      setAcomps((l) => l.map((a, i) => {
        if (i !== onde || !mesmo(a)) return a;
        const r = aplicarCadastro(a, a.auto, cad);
        return { ...r.form, auto: r.auto, aviso };
      }));
    }
  }

  // veio do "Refazer reserva" do funil: já procura o cadastro
  const iniciou = useRef(false);
  useEffect(() => {
    if (iniciou.current || !refazer?.cpf) return;
    iniciou.current = true;
    queueMicrotask(() => void buscar(refazer.cpf, "", "c"));
  });

  function salvar() {
    setErro("");
    const faltam: string[] = [];
    if (!v) faltam.push("viagem");
    if (f.nome.trim().length < 2) faltam.push("nome");
    if (!cpfValido(f.cpf)) faltam.push("CPF válido");
    if (!f.nasc) faltam.push("nascimento");
    if (f.tel.replace(/\D/g, "").length < 10) faltam.push("WhatsApp");
    if (f.cep.replace(/\D/g, "").length !== 8) faltam.push("CEP");
    if (!f.rua.trim() || !f.num.trim() || !f.bairro.trim() || !f.cidade.trim()) faltam.push("endereço");
    if (!f.embarque) faltam.push("embarque");
    acomps.forEach((a, i) => { if (!a.nome.trim() || !a.nasc) faltam.push(`acompanhante ${i + 1} (nome e nascimento)`); });
    if (faltam.length) return setErro(`Falta preencher: ${faltam.join(", ")}.`);
    if (faltaVaga) return setErro(`Não há vagas para ${pax - deColo} passageiros nesta viagem (restam ${v!.restam}).`);
    const sinal = Math.round((total / 2) * 100) / 100;
    const payload = {
      viagem: { id: v!.id, destino: v!.destino, data: v!.data, dia: v!.dia, valor: v!.valor },
      contratante: {
        nome: f.nome.trim(), rg: f.rg.trim(), cpf: f.cpf, nascimento: dataBr(f.nasc), idade: idadeHoje(f.nasc), telefone: f.tel, email: f.email.trim(),
        endereco: `${f.rua.trim()}, ${f.num.trim()}${f.comp.trim() ? ` - ${f.comp.trim()}` : ""} - ${f.bairro.trim()}, ${f.cidade.trim()} - CEP ${f.cep}`,
        cep: f.cep, cidade: f.cidade.trim(), embarque: f.embarque, emergenciaNome: f.emgNome.trim(), emergenciaTelefone: f.emgTel, valor: valorC, autorizacao: "",
      },
      acompanhantes: acomps.map((a, i) => ({ nome: a.nome.trim(), rg: a.rg.trim(), cpf: a.cpf, nascimento: dataBr(a.nasc), idade: idadeHoje(a.nasc), valor: valores[i], autorizacao: "", embarque: f.embarque })),
      pagamento: { forma, parcelas: forma === "Cartão de crédito" ? f.parcelas : 1, total, sinal, quitar, agora: quitar ? total : sinal },
      saude: f.saude.trim(), observacoes: f.obs.trim(), aceitaNovidades: f.novidades,
      prazoSinal: prazo24hIso(),
    };
    iniciar(async () => {
      const r = await criarReservaLoja(payload, refazer?.cartao);
      if (!r.ok) return setErro(r.erro);
      router.push(`/reservas/${r.codigo}`);
    });
  }

  const opcoesEmb = Array.from(new Set((v?.embarques ?? []).map(pontoDe).filter(Boolean)));

  return (
    <form className="grid gap-6 lg:grid-cols-[1fr_320px]" onSubmit={(e) => { e.preventDefault(); salvar(); }}>
      <div className="space-y-6">
        {refazer ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p><b>Refazendo a reserva de {refazer.cliente}</b> ({refazer.codigo}, excluída).{viagemId ? "" : " Escolha a viagem."} Confirme o embarque com o cliente e salve: a vaga só é garantida depois de salvar.</p>
            {refazer.outros.length ? <p className="mt-1">Também viajavam: {refazer.outros.join(", ")}. Adicione em Acompanhantes se ainda forem.</p> : null}
          </div>
        ) : null}
        <section className="cartao p-5">
          <h2 className="mb-3 text-base font-semibold text-slate-900">1. Viagem</h2>
          <Campo rotulo="Viagem *" dica="As vagas contam junto com as reservas do site.">
            <select className="campo" value={viagemId} onChange={(e) => { setViagemId(e.target.value); set("embarque", ""); }} required>
              <option value="">Escolha a viagem</option>
              {viagens.map((x) => (
                <option key={x.id} value={x.id} disabled={x.restam === 0}>
                  {x.destino} · {x.data}{x.dia ? ` (${x.dia})` : ""} · {brl(x.valor)}{x.restam == null ? "" : x.restam === 0 ? " · ESGOTADA" : ` · ${x.restam} vaga${x.restam === 1 ? "" : "s"}`}
                </option>
              ))}
            </select>
          </Campo>
        </section>

        <section className="cartao p-5">
          <h2 className="mb-1 text-base font-semibold text-slate-900">2. Contratante</h2>
          <p className="mb-3 text-xs text-slate-500">Cliente que já viajou: digite só o CPF que o resto é preenchido. Sem o CPF, use o RG e a data de nascimento.</p>
          <Aviso {...aviso} />
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo rotulo="CPF *" dica={dicaCpf(f.cpf)}><input className="campo" inputMode="numeric" autoComplete="off" value={f.cpf} onChange={(e) => { const cpf = formatarCpf(e.target.value); if (cpf === f.cpf) return; atual.current = { ...atual.current, cpf }; set("cpf", cpf); if (cpfValido(cpf)) buscar(cpf, "", "c"); else setAviso(SEM_AVISO); }} /></Campo>
            <Campo rotulo="RG (opcional)"><input className="campo" value={f.rg} onChange={(e) => set("rg", e.target.value)} onBlur={() => { if (!f.cpf) buscar(f.rg, f.nasc, "c"); }} /></Campo>
            <Campo rotulo="Nascimento *"><input className="campo" type="date" value={f.nasc} onChange={(e) => set("nasc", e.target.value)} onBlur={() => { if (!f.cpf) buscar(f.rg, f.nasc, "c"); }} /></Campo>
            <div className="sm:col-span-2"><Campo rotulo="Nome completo *"><input className="campo" value={f.nome} onChange={(e) => set("nome", e.target.value)} /></Campo></div>
            <Campo rotulo="WhatsApp *"><input className="campo" inputMode="tel" value={f.tel} onChange={(e) => set("tel", tel(e.target.value))} /></Campo>
            <div className="sm:col-span-2"><Campo rotulo="E-mail"><input className="campo" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} /></Campo></div>
            <Campo rotulo="CEP *"><input className="campo" inputMode="numeric" value={f.cep} onChange={(e) => set("cep", cepFmt(e.target.value))} /></Campo>
            <div className="sm:col-span-2"><Campo rotulo="Rua *"><input className="campo" value={f.rua} onChange={(e) => set("rua", e.target.value)} /></Campo></div>
            <Campo rotulo="Número *"><input className="campo" value={f.num} onChange={(e) => set("num", e.target.value)} /></Campo>
            <Campo rotulo="Complemento"><input className="campo" value={f.comp} onChange={(e) => set("comp", e.target.value)} /></Campo>
            <Campo rotulo="Bairro *"><input className="campo" value={f.bairro} onChange={(e) => set("bairro", e.target.value)} /></Campo>
            <Campo rotulo="Cidade *"><input className="campo" value={f.cidade} onChange={(e) => set("cidade", e.target.value)} /></Campo>
            <div className="sm:col-span-2">
              <Campo rotulo="Ponto de embarque *">
                <select className="campo" value={f.embarque} onChange={(e) => set("embarque", e.target.value)} disabled={!v}>
                  <option value="">{v ? "Escolha o ponto" : "Escolha a viagem primeiro"}</option>
                  {opcoesEmb.map((e) => <option key={e} value={e}>{e}</option>)}
                </select>
              </Campo>
            </div>
            <Campo rotulo="Contato de emergência"><input className="campo" value={f.emgNome} onChange={(e) => set("emgNome", e.target.value)} /></Campo>
            <Campo rotulo="Telefone de emergência"><input className="campo" inputMode="tel" value={f.emgTel} onChange={(e) => set("emgTel", tel(e.target.value))} /></Campo>
            <Campo rotulo="Valor do contratante" dica={precoC ? precoC.rotulo : ""}>
              <input className="campo" inputMode="decimal" value={f.valorEditado ? f.valor : String(precoC?.valor ?? "").replace(".", ",")} onChange={(e) => setF((o) => ({ ...o, valor: e.target.value, valorEditado: true }))} />
            </Campo>
          </div>
        </section>

        <section className="cartao p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">3. Acompanhantes ({acomps.length})</h2>
            <button type="button" className="botao-secundario" onClick={() => setAcomps((l) => [...l, vazioAcomp()])}><Plus className="size-4" aria-hidden /> Adicionar</button>
          </div>
          {acomps.length === 0 ? <p className="text-sm text-slate-400">Sem acompanhantes.</p> : null}
          <ul className="space-y-3">
            {acomps.map((a, i) => (
              <li key={i} className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-semibold text-slate-700">Acompanhante {i + 1}</p>
                  <button type="button" onClick={() => setAcomps((l) => l.filter((_, j) => j !== i))} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Tirar acompanhante ${i + 1}`}><Trash2 className="size-4" aria-hidden /></button>
                </div>
                <Aviso {...a.aviso} />
                <div className="grid gap-3 sm:grid-cols-4">
                  <Campo rotulo="CPF" dica={dicaCpf(a.cpf)}><input className="campo" inputMode="numeric" autoComplete="off" value={a.cpf} onChange={(e) => { const cpf = formatarCpf(e.target.value); if (cpf === a.cpf) return; setAcomps((l) => l.map((x, j) => (j === i ? { ...x, cpf, aviso: SEM_AVISO } : x))); if (cpfValido(cpf)) buscar(cpf, "", i); }} /></Campo>
                  <Campo rotulo="RG"><input className="campo" value={a.rg} onChange={(e) => setAcomps((l) => l.map((x, j) => (j === i ? { ...x, rg: e.target.value } : x)))} onBlur={() => { if (!a.cpf) buscar(a.rg, a.nasc, i); }} /></Campo>
                  <Campo rotulo="Nascimento *"><input className="campo" type="date" value={a.nasc} onChange={(e) => setAcomps((l) => l.map((x, j) => (j === i ? { ...x, nasc: e.target.value } : x)))} onBlur={() => { if (!a.cpf) buscar(a.rg, a.nasc, i); }} /></Campo>
                  <Campo rotulo="Valor" dica={precos[i]?.rotulo ?? ""}>
                    <input className="campo" inputMode="decimal" value={a.editado ? a.valor : String(precos[i]?.valor ?? "").replace(".", ",")} onChange={(e) => setAcomps((l) => l.map((x, j) => (j === i ? { ...x, valor: e.target.value, editado: true } : x)))} />
                  </Campo>
                  <div className="sm:col-span-4"><Campo rotulo="Nome completo *"><input className="campo" value={a.nome} onChange={(e) => setAcomps((l) => l.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))} /></Campo></div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="cartao p-5">
          <h2 className="mb-3 text-base font-semibold text-slate-900">4. Pagamento e observações</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo rotulo="Forma de pagamento" dica={soPix ? "Aniversariante com os 10%: pagamento somente no Pix. Para outra forma, volte ao valor cheio." : ""}>
              <select className="campo" value={forma} onChange={(e) => set("forma", e.target.value)} disabled={soPix}>
                {["Pix", "Dinheiro", "Cartão de débito", "Cartão de crédito"].map((x) => <option key={x}>{x}</option>)}
              </select>
            </Campo>
            {forma === "Cartão de crédito" ? (
              <Campo rotulo="Parcelas">
                <select className="campo" value={f.parcelas} onChange={(e) => set("parcelas", Number(e.target.value))}>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}x</option>)}
                </select>
              </Campo>
            ) : null}
            <Campo rotulo="Pagar agora" dica={soTotal ? "Faltam 10 dias ou menos: só o valor total." : ""}>
              <select className="campo" value={quitar ? "total" : "sinal"} onChange={(e) => set("quitar", e.target.value === "total")} disabled={soTotal}>
                <option value="sinal">Sinal de 50% ({brl(total / 2)})</option>
                <option value="total">Valor total ({brl(total)})</option>
              </select>
            </Campo>
            <div className="sm:col-span-3"><Campo rotulo="Necessidades / saúde"><textarea className="campo" rows={2} value={f.saude} onChange={(e) => set("saude", e.target.value)} /></Campo></div>
            <div className="sm:col-span-3"><Campo rotulo="Observações"><textarea className="campo" rows={2} value={f.obs} onChange={(e) => set("obs", e.target.value)} /></Campo></div>
            <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-3"><input type="checkbox" checked={f.novidades} onChange={(e) => set("novidades", e.target.checked)} /> Aceita receber novidades pelo WhatsApp</label>
          </div>
        </section>
      </div>

      <aside className="lg:sticky lg:top-4 lg:self-start">
        <div className="cartao space-y-3 p-5">
          <h2 className="text-base font-semibold text-slate-900">Resumo</h2>
          {v ? (
            <>
              <p className="text-sm text-slate-700"><b>{v.destino}</b> · {v.data}</p>
              {v.restam != null ? <p className={`text-xs font-semibold ${faltaVaga ? "text-red-700" : "text-slate-500"}`}>{v.restam} vaga{v.restam === 1 ? "" : "s"} · {pax} passageiro{pax === 1 ? "" : "s"} nesta reserva{deColo ? ` (${deColo} de colo, não usa vaga)` : ""}</p> : null}
              <ul className="space-y-1 text-sm">
                <li className="flex justify-between gap-2"><span className="truncate">{f.nome || "Contratante"}</span><span>{valorC ? brl(valorC) : "isento"}</span></li>
                {acomps.map((a, i) => <li key={i} className="flex justify-between gap-2"><span className="truncate">{a.nome || `Acompanhante ${i + 1}`}</span><span>{valores[i] ? brl(valores[i]) : "isento"}</span></li>)}
              </ul>
              <p className="flex justify-between border-t border-slate-100 pt-2 font-semibold"><span>Total</span><span>{brl(total)}</span></p>
              <p className="text-sm text-slate-600">Pagar agora: <b>{quitar ? `valor total (${brl(total)})` : `sinal (${brl(total / 2)})`}</b></p>
            </>
          ) : <p className="text-sm text-slate-400">Escolha a viagem.</p>}
          {erro ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{erro}</p> : null}
          <button type="submit" className="botao-primario w-full" disabled={salvando}><Save className="size-4" aria-hidden /> {salvando ? "Salvando…" : "Salvar reserva da loja"}</button>
          <p className="text-xs text-slate-500">Depois de salvar abre a reserva: toque em &quot;Sinal pago na loja&quot; ou &quot;Pago tudo na loja&quot; para mandar o contrato ao WhatsApp do cliente.</p>
        </div>
      </aside>
    </form>
  );
}
