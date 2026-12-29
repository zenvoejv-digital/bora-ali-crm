"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { Check, Copy, MessageCircle, Send, UserPlus } from "lucide-react";
import {
  aguardandoSinal, arquivoContatos, gruposDeEmbarque, linkDoGrupo, mensagemConvite, nomeDoArquivo, nomeDoGrupo, telefoneLegivel, type PassageiroGrupo,
} from "@/lib/grupos-whatsapp";
import { linkWhatsApp } from "@/lib/whatsapp";

const BOTAO = "inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200";

/** O que o gestor já fez nesta viagem (fica guardado neste aparelho). */
type Andamento = { salvos?: boolean; links?: Record<string, string>; convidados?: Record<string, string[]>; prontos?: Record<string, boolean> };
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

/** Passo a passo: salvar todos os contatos de uma vez, criar um grupo por ponto e convidar por link quem faltar. */
export function GruposWhatsApp({ viagemId, destino, dataIda, passageiros }: { viagemId: string; destino: string; dataIda: string; passageiros: PassageiroGrupo[] }) {
  const chave = `bora-ali:grupos:${viagemId}`;
  const bruto = useSyncExternalStore(assinar, () => ler(chave), () => "{}");
  const feito = useMemo(() => interpretar(bruto), [bruto]);
  const mudar = (m: Partial<Andamento>) => gravar(chave, { ...interpretar(ler(chave)), ...m });
  const [comAguardando, setComAguardando] = useState(false);
  const [copiado, setCopiado] = useState("");
  const [erro, setErro] = useState("");

  const aguardando = passageiros.filter((p) => aguardandoSinal(p.status)).length;
  const grupos = useMemo(
    () => gruposDeEmbarque(comAguardando ? passageiros : passageiros.filter((p) => !aguardandoSinal(p.status))).map((g) => ({ ...g, nome: nomeDoGrupo(destino, dataIda, g.curto) })),
    [passageiros, comAguardando, destino, dataIda],
  );
  const total = grupos.reduce((s, g) => s + g.contatos.length, 0);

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
    baixar(nomeDoArquivo(nomeDoGrupo(destino, dataIda, "")), grupos.map((g) => arquivoContatos(g.nome, g.contatos)).join(""));
    mudar({ salvos: true });
  }

  if (!passageiros.length) return <p className="cartao p-5 text-sm text-slate-500">Ainda não há passageiros nesta viagem.</p>;

  return (
    <div className="space-y-4">
      {aguardando ? (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" className="size-4" checked={comAguardando} onChange={(e) => setComAguardando(e.target.checked)} />
          Incluir quem ainda está aguardando sinal ({aguardando} passageiro{aguardando === 1 ? "" : "s"})
        </label>
      ) : null}
      {erro ? <p role="alert" className="text-sm font-semibold text-red-700">{erro}</p> : null}

      {total ? (
        <section className="cartao p-5">
          <h2 className="text-base font-semibold text-slate-900">1. Salve os contatos no celular (uma vez só)</h2>
          <p className="mt-1 text-sm text-slate-600">Pelo celular da agência: toque no botão, abra o arquivo e confirme. Entram todos os clientes da viagem.</p>
          <button type="button" onClick={salvarTodos} className="botao-primario mt-3 w-full sm:w-auto">
            {feito.salvos ? <Check className="size-4" aria-hidden /> : <UserPlus className="size-4" aria-hidden />} {feito.salvos ? "Baixar de novo" : `Salvar ${total} contato${total === 1 ? "" : "s"}`}
          </button>
        </section>
      ) : <p className="cartao p-5 text-sm text-slate-500">Nenhum passageiro com sinal pago e telefone válido.</p>}

      {grupos.length ? <h2 className="pt-2 text-base font-semibold text-slate-900">2. Crie um grupo para cada ponto de embarque</h2> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {grupos.map((g) => {
          const pronto = !!feito.prontos?.[g.ponto];
          const colado = feito.links?.[g.ponto] ?? "";
          const link = linkDoGrupo(colado);
          const convidados = feito.convidados?.[g.ponto] ?? [];
          const convite = (c: { nome: string; telefone: string }) => linkWhatsApp(c.telefone, mensagemConvite({ nome: c.nome, destino, dataIda, ponto: g.ponto, link })) ?? "";
          const marcar = (tel: string) => mudar({ convidados: { ...feito.convidados, [g.ponto]: [...new Set([...convidados, tel])] } });
          return (
            <section key={g.ponto} aria-label={g.ponto} className={`cartao min-w-0 p-5 ${pronto ? "ring-2 ring-emerald-400" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-900">{g.ponto}</h3>
                  <p className="text-sm text-slate-600">{g.contatos.length} contato{g.contatos.length === 1 ? "" : "s"}</p>
                </div>
                <label className="flex shrink-0 items-center gap-1.5 text-sm font-medium text-slate-700">
                  <input type="checkbox" className="size-4" checked={pronto} onChange={(e) => mudar({ prontos: { ...feito.prontos, [g.ponto]: e.target.checked } })} /> Grupo pronto
                </label>
              </div>
              {g.contatos.length ? (
                <>
                  <p className="mt-3 text-sm text-slate-700">No WhatsApp, toque em <b>Novo grupo</b> e cole este nome na busca. Marque todos e use o mesmo nome no grupo.</p>
                  <button type="button" onClick={() => copiar(`${g.ponto}-nome`, g.nome)} className={`${BOTAO} mt-2 w-full justify-between text-left`}>
                    <span className="min-w-0 break-words">{g.nome}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-primaria">{copiado === `${g.ponto}-nome` ? <><Check className="size-4" aria-hidden /> Copiado</> : <><Copy className="size-4" aria-hidden /> Copiar</>}</span>
                  </button>
                  <details className="mt-3 border-t border-slate-100 pt-3">
                    <summary className="cursor-pointer text-sm font-semibold text-primaria">Faltou alguém? Convide por link</summary>
                    <label className="mt-2 block text-sm text-slate-700">
                      No grupo, toque em <b>Convidar via link</b>, copie e cole aqui:
                      <input
                        type="url" inputMode="url" autoComplete="off" placeholder="https://chat.whatsapp.com/…" className="campo mt-1" value={colado}
                        onChange={(e) => mudar({ links: { ...feito.links, [g.ponto]: linkDoGrupo(e.target.value) || e.target.value } })}
                      />
                    </label>
                    {colado && !link ? <p role="alert" className="mt-1 text-xs font-semibold text-red-700">Esse não é um link de grupo do WhatsApp.</p> : null}
                  </details>
                  <ul className="mt-3 divide-y divide-slate-100 text-sm text-slate-700">
                    {g.contatos.map((c) => (
                      <li key={c.telefone} className="flex items-center justify-between gap-3 py-2">
                        <span className="min-w-0">
                          <span className="block break-words font-medium">{c.nome}{c.pessoas.length > 1 ? <span className="font-normal text-slate-500"> + {c.pessoas.length - 1}</span> : null}</span>
                          <span className="text-xs tabular-nums text-slate-500">{telefoneLegivel(c.telefone)}</span>
                        </span>
                        {link ? (
                          <a href={convite(c)} target="_blank" rel="noopener noreferrer" onClick={() => marcar(c.telefone)} className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${convidados.includes(c.telefone) ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"}`}>
                            {convidados.includes(c.telefone) ? <Check className="size-4" aria-hidden /> : <Send className="size-4" aria-hidden />} {convidados.includes(c.telefone) ? "Aberto" : "Convidar"}
                          </a>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  <button type="button" onClick={() => copiar(`${g.ponto}-num`, g.contatos.map((c) => telefoneLegivel(c.telefone)).join("\n"))} className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:underline">
                    <MessageCircle className="size-3.5" aria-hidden /> {copiado === `${g.ponto}-num` ? "Números copiados" : "Copiar só os números"}
                  </button>
                </>
              ) : null}
              {g.semTelefone.length ? <p className="mt-2 text-xs font-semibold text-amber-700">Sem telefone válido: {g.semTelefone.join(", ")}. Corrija na lista de embarque.</p> : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}
