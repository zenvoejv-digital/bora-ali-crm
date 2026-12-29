"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { Check, Copy, Send, UserPlus } from "lucide-react";
import {
  aguardandoSinal, arquivoContatos, contatosDaViagem, linkDoGrupo, mensagemConvite, nomeDoArquivo, nomeDoGrupo, telefoneLegivel, type PassageiroGrupo,
} from "@/lib/grupos-whatsapp";
import { linkWhatsApp } from "@/lib/whatsapp";

const BOTAO = "inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200";

/** O que o gestor já fez nesta viagem (fica guardado neste aparelho). */
type Andamento = { salvos?: boolean; link?: string; convidados?: string[]; pronto?: boolean };
const ouvintes = new Set<() => void>();
const memoria: Record<string, string> = {};
function ler(chave: string): string {
  try {
    return localStorage.getItem(chave) ?? "{}";
  } catch {
    return memoria[chave] ?? "{}";
  }
}
function gravar(chave: string, valor: Andamento) {
  memoria[chave] = JSON.stringify(valor);
  try {
    localStorage.setItem(chave, memoria[chave]);
  } catch {
    /* sem armazenamento: vale só enquanto a página está aberta */
  }
  ouvintes.forEach((f) => f());
}
const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
};
function interpretar(bruto: string): Andamento {
  try {
    const v = JSON.parse(bruto);
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

function baixar(nome: string, conteudo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: "text/vcard;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Passo a passo: salvar todos os contatos, criar o grupo da viagem e convidar por link quem faltar. */
export function GruposWhatsApp({ viagemId, destino, dataIda, passageiros }: { viagemId: string; destino: string; dataIda: string; passageiros: PassageiroGrupo[] }) {
  const chave = `bora-ali:grupo:${viagemId}`;
  const bruto = useSyncExternalStore(assinar, () => ler(chave), () => "{}");
  const feito = useMemo(() => interpretar(bruto), [bruto]);
  const mudar = (m: Partial<Andamento>) => gravar(chave, { ...interpretar(ler(chave)), ...m });
  const [comAguardando, setComAguardando] = useState(false);
  const [copiado, setCopiado] = useState("");
  const [erro, setErro] = useState("");

  const aguardando = passageiros.filter((p) => aguardandoSinal(p.status)).length;
  const { contatos, semTelefone } = useMemo(
    () => contatosDaViagem(comAguardando ? passageiros : passageiros.filter((p) => !aguardandoSinal(p.status))),
    [passageiros, comAguardando],
  );
  const nome = nomeDoGrupo(destino, dataIda);
  const colado = feito.link ?? "";
  const link = linkDoGrupo(colado);
  const convidados = feito.convidados ?? [];

  async function copiar(id: string, texto: string) {
    setErro("");
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(id);
      setTimeout(() => setCopiado((c) => (c === id ? "" : c)), 1500);
    } catch {
      setErro("O navegador não deixou copiar. Selecione o texto e copie à mão.");
    }
  }

  function salvarTodos() {
    baixar(nomeDoArquivo(nome), arquivoContatos(nome, contatos));
    mudar({ salvos: true });
  }

  if (!passageiros.length) return <p className="cartao p-5 text-sm text-slate-500">Ainda não há passageiros nesta viagem.</p>;

  return (
    <div className="max-w-3xl space-y-4">
      {aguardando ? (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" className="size-4 shrink-0" checked={comAguardando} onChange={(e) => setComAguardando(e.target.checked)} />
          Incluir quem ainda está aguardando sinal ({aguardando} passageiro{aguardando === 1 ? "" : "s"})
        </label>
      ) : null}
      {erro ? <p role="alert" className="text-sm font-semibold text-red-700">{erro}</p> : null}
      {!contatos.length ? <p className="cartao p-5 text-sm text-slate-500">Nenhum passageiro com sinal pago e telefone válido.</p> : (
        <>
          <section className="cartao p-5">
            <h2 className="text-base font-semibold text-slate-900">1. Salve os contatos no celular</h2>
            <p className="mt-1 text-sm text-slate-600">Pelo celular da agência: toque no botão, abra o arquivo e confirme. Entram todos os clientes da viagem.</p>
            <button type="button" onClick={salvarTodos} className="botao-primario mt-3 w-full sm:w-auto">
              {feito.salvos ? <Check className="size-4" aria-hidden /> : <UserPlus className="size-4" aria-hidden />} {feito.salvos ? "Baixar de novo" : `Salvar ${contatos.length} contato${contatos.length === 1 ? "" : "s"}`}
            </button>
          </section>

          <section className={`cartao p-5 ${feito.pronto ? "ring-2 ring-emerald-400" : ""}`}>
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">2. Crie o grupo da viagem</h2>
              <label className="flex shrink-0 items-center gap-1.5 text-sm font-medium text-slate-700">
                <input type="checkbox" className="size-4" checked={!!feito.pronto} onChange={(e) => mudar({ pronto: e.target.checked })} /> Grupo pronto
              </label>
            </div>
            <p className="mt-1 text-sm text-slate-600">No WhatsApp, toque em <b>Novo grupo</b> e cole este nome na busca. Marque todos e use o mesmo nome no grupo.</p>
            <button type="button" onClick={() => copiar("nome", nome)} className={`${BOTAO} mt-3 w-full justify-between text-left`}>
              <span className="min-w-0 break-words">{nome}</span>
              <span className="inline-flex shrink-0 items-center gap-1 text-primaria">{copiado === "nome" ? <><Check className="size-4" aria-hidden /> Copiado</> : <><Copy className="size-4" aria-hidden /> Copiar</>}</span>
            </button>
            <details className="mt-3 border-t border-slate-100 pt-3">
              <summary className="cursor-pointer text-sm font-semibold text-primaria">Faltou alguém? Convide por link</summary>
              <label className="mt-2 block text-sm text-slate-700">
                No grupo, toque em <b>Convidar via link</b>, copie e cole aqui. O botão Convidar aparece ao lado de cada cliente.
                <input type="url" inputMode="url" autoComplete="off" placeholder="https://chat.whatsapp.com/…" className="campo mt-1" value={colado} onChange={(e) => mudar({ link: linkDoGrupo(e.target.value) || e.target.value })} />
              </label>
              {colado && !link ? <p role="alert" className="mt-1 text-xs font-semibold text-red-700">Esse não é um link de grupo do WhatsApp.</p> : null}
            </details>
          </section>

          <section className="cartao p-5" aria-label="Contatos da viagem">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">Números da viagem ({contatos.length})</h2>
              <button type="button" onClick={() => copiar("num", contatos.map((c) => telefoneLegivel(c.telefone)).join("\n"))} className={BOTAO}>
                {copiado === "num" ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />} {copiado === "num" ? "Copiados" : "Copiar todos"}
              </button>
            </div>
            <ul className="mt-2 divide-y divide-slate-100 text-sm text-slate-700">
              {contatos.map((c) => {
                const aberto = convidados.includes(c.telefone);
                return (
                  <li key={c.telefone} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block break-words font-medium">{c.nome}{c.pessoas.length > 1 ? <span className="font-normal text-slate-500"> + {c.pessoas.length - 1}</span> : null}</span>
                      <span className="tabular-nums text-slate-600">{telefoneLegivel(c.telefone)}</span>
                    </span>
                    {link ? (
                      <a
                        href={linkWhatsApp(c.telefone, mensagemConvite({ nome: c.nome, destino, dataIda, link })) ?? ""}
                        target="_blank" rel="noopener noreferrer"
                        onClick={() => mudar({ convidados: [...new Set([...convidados, c.telefone])] })}
                        className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${aberto ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"}`}
                      >
                        {aberto ? <Check className="size-4" aria-hidden /> : <Send className="size-4" aria-hidden />} {aberto ? "Aberto" : "Convidar"}
                      </a>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
      {semTelefone.length ? <p className="text-sm font-semibold text-amber-700">Sem telefone válido: {semTelefone.join(", ")}. Corrija na lista de embarque.</p> : null}
    </div>
  );
}
