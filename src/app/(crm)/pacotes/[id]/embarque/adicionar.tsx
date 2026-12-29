"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Baby, UserPlus } from "lucide-react";
import { precoPassageiro, type ViagemPreco } from "@/lib/preco-passageiro";
import { cpfValido, formatarCpf } from "@/lib/cpf";
import { aplicarCadastro, type Preenchidos } from "@/lib/preencher-cadastro";
import { adicionarPassageiroReserva, buscarCadastroLoja, tirarPassageiroReserva } from "../../../reservas/actions";
import type { LinhaLista } from "./lista";

const VAZIO = { nome: "", nascimento: "", cpf: "" };

/** Inclui acompanhante ou criança de colo numa reserva que já está na lista. */
export function AdicionarPassageiro({ viagemId, viagem, linhas }: { viagemId: string; viagem: ViagemPreco; linhas: LinhaLista[] }) {
  const [codigo, setCodigo] = useState("");
  const [colo, setColo] = useState(false);
  const [f, setF] = useState(VAZIO);
  const [valorDigitado, setValor] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const atual = useRef(f);
  const auto = useRef<Preenchidos>({});
  useEffect(() => { atual.current = f; }, [f]);
  const [salvando, iniciar] = useTransition();
  const preco = precoPassageiro(viagem, f.nascimento);
  const valor = valorDigitado ?? preco.valor.toFixed(2).replace(".", ",");
  const reservas = linhas.filter((l) => l.contratante).sort((a, b) => a.nome.localeCompare(b.nome));

  /** CPF completo: se já tem cadastro, nome e nascimento entram sozinhos. */
  async function mudarCpf(digitado: string) {
    const cpf = formatarCpf(digitado);
    if (cpf === f.cpf) return;
    atual.current = { ...f, cpf };
    setF(atual.current);
    setAviso("");
    if (!cpfValido(cpf)) return;
    setAviso("Procurando cadastro…");
    const d = await buscarCadastroLoja(cpf).catch(() => undefined);
    if (atual.current.cpf !== cpf) return;
    if (d === undefined) return setAviso("Sem conexão para procurar o cadastro. Preencha à mão.");
    const r = aplicarCadastro(atual.current, auto.current, d && { nome: d.nome, nascimento: d.nascimento });
    auto.current = r.auto;
    setF(r.form);
    setAviso(d ? `Cliente encontrado: ${d.nome}. Confira os dados.` : "CPF ainda sem cadastro. Preencha os dados.");
  }

  const id = (x: string) => `add-${viagemId}-${x}`;
  const opcao = (ativo: boolean) => `inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium ${ativo ? "border-primaria bg-sky-50 text-primaria" : "border-slate-300 bg-white text-slate-700"}`;

  return (
    <details className="cartao mb-4 p-4 print:hidden">
      <summary className="cursor-pointer text-sm font-semibold text-slate-900"><UserPlus className="mr-1 inline size-4" aria-hidden /> Adicionar acompanhante ou criança de colo</summary>
      <form
        className="mt-3 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setErro("");
          iniciar(async () => {
            const r = await adicionarPassageiroReserva(codigo, { colo, ...f, valor }).catch(() => ({ ok: false, mensagem: "Sem conexão. Confira a lista antes de tentar de novo." }));
            // deu certo: a lista recarrega com o passageiro novo; o recado fica na tela
            if (r.ok) window.alert(r.mensagem);
            else setErro(r.mensagem);
          });
        }}
      >
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Quem vai entrar">
          <label className={opcao(!colo)}><input type="radio" name={id("tipo")} className="sr-only" checked={!colo} onChange={() => setColo(false)} /><UserPlus className="size-4" aria-hidden /> Acompanhante</label>
          <label className={opcao(colo)}><input type="radio" name={id("tipo")} className="sr-only" checked={colo} onChange={() => setColo(true)} /><Baby className="size-4" aria-hidden /> Criança de colo</label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs text-slate-600 lg:col-span-3">
            Vai com (reserva)
            <select className="campo mt-1" required value={codigo} onChange={(e) => setCodigo(e.target.value)}>
              <option value="">Escolha o contratante</option>
              {reservas.map((r) => <option key={r.codigo} value={r.codigo}>{r.nome} · {r.codigo}</option>)}
            </select>
          </label>
          <label className="text-xs text-slate-600">
            CPF
            <input className="campo mt-1" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="000.000.000-00" value={f.cpf} onChange={(e) => mudarCpf(e.target.value)} />
            <span role="status" className="mt-0.5 block text-[11px] text-slate-600">{aviso || "Quem já tem cadastro: só o CPF preenche o resto."}</span>
          </label>
          <label className="text-xs text-slate-600">Nome completo<input className="campo mt-1" required minLength={2} maxLength={150} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></label>
          <label className="text-xs text-slate-600">Data de nascimento<input className="campo mt-1" type="date" required min="1900-01-01" value={f.nascimento} onChange={(e) => setF({ ...f, nascimento: e.target.value })} /></label>
          {!colo ? (
            <label className="text-xs text-slate-600">
              Valor (R$)
              <input className="campo mt-1" inputMode="decimal" required value={valor} onChange={(e) => setValor(e.target.value)} />
              {f.nascimento ? <span className="mt-0.5 block text-[11px] text-slate-500">Pela tabela: {preco.rotulo}</span> : null}
            </label>
          ) : null}
        </div>
        <p className="text-xs text-slate-500">{colo ? "Fica marcada na lista, não paga, não ocupa banco e não entra na contagem." : "Ocupa uma vaga e soma no total da reserva."}</p>
        {erro ? <p role="alert" className="text-xs font-semibold text-red-700">{erro}</p> : null}
        <button type="submit" disabled={salvando} className="botao-primario disabled:opacity-60">{salvando ? "Incluindo…" : colo ? "Adicionar criança de colo" : "Adicionar acompanhante"}</button>
      </form>
    </details>
  );
}

/** Desfaz uma inclusão feita por aqui. */
export function TirarPassageiro({ codigo, ordem, nome }: { codigo: string; ordem: number; nome: string }) {
  const [tirando, iniciar] = useTransition();
  return (
    <button
      type="button"
      disabled={tirando}
      onClick={() => {
        if (!window.confirm(`Tirar ${nome} da reserva ${codigo}?`)) return;
        iniciar(async () => {
          const r = await tirarPassageiroReserva(codigo, ordem).catch(() => ({ ok: false, mensagem: "Sem conexão. Tente de novo." }));
          if (!r.ok || /Total/.test(r.mensagem)) window.alert(r.mensagem);
        });
      }}
      className="ml-1 font-semibold text-red-700 hover:underline print:hidden"
    >
      {tirando ? "tirando…" : "tirar"}
    </button>
  );
}
