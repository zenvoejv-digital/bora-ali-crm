import clsx from "clsx";
import { Baby, FileText, MessageCircle, ShieldAlert, ShieldCheck, Stamp } from "lucide-react";
import { textoIdade, situacaoAutorizacao, type Menor } from "@/lib/menores";
import { linkWhatsApp, primeiroNome } from "@/lib/whatsapp";

const COR_TOM = {
  ok: "bg-emerald-100 text-emerald-800",
  alerta: "bg-amber-100 text-amber-800",
  pendente: "bg-red-100 text-red-800",
} as const;

/** Selo curto para listas: "Menor · 15 anos". */
export function SeloMenor({ idade, meses = null, className }: { idade: number | null; meses?: number | null; className?: string }) {
  return (
    <span className={clsx("selo inline-flex items-center gap-1 bg-orange-100 text-orange-800", className)}>
      <Baby className="size-3" aria-hidden /> {idade === 0 ? "Bebê" : "Menor"}{idade !== null ? ` · ${textoIdade(idade, meses)}` : ""}
    </span>
  );
}

function Dado({ rotulo, valor, largo }: { rotulo: string; valor: string; largo?: boolean }) {
  if (!valor) return null;
  return (
    <div className={clsx("min-w-0", largo && "col-span-2")}>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{rotulo}</dt>
      <dd className="truncate text-sm text-slate-800" title={valor}>{valor}</dd>
    </div>
  );
}

/** Quadro com cada menor da reserva: situação da autorização, PDF e dados de quem assina. */
export function MenoresReserva({ menores, codigo, destino }: { menores: Menor[]; codigo: string; destino: string }) {
  if (!menores.length) return null;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {menores.map((m) => {
        const s = situacaoAutorizacao(m);
        const r = m.responsavel;
        const wa = r ? linkWhatsApp(r.telefone, `Olá, ${primeiroNome(r.nome)}! Aqui é da Bora Ali Excursões, sobre a autorização de viagem de ${primeiroNome(m.nome)} (reserva ${codigo}, ${destino}).`) : null;
        return (
          <section key={m.nome} className="rounded-xl border border-orange-200 bg-orange-50/50 p-4" aria-label={`Menor: ${m.nome}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{m.nome}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <SeloMenor idade={m.idadeNaViagem} meses={m.mesesNaViagem} />
                  <span className="text-xs text-slate-500">{m.ehContratante ? "é o contratante" : "acompanhante"}{m.idadeNaViagem !== null ? " · idade no dia da viagem" : ""}</span>
                </div>
              </div>
              <span className={clsx("selo inline-flex items-center gap-1", COR_TOM[s.tom])}>
                {s.tom === "ok" ? <ShieldCheck className="size-3.5" aria-hidden /> : <ShieldAlert className="size-3.5" aria-hidden />} {s.texto}
              </span>
            </div>

            {m.situacao === "pendente" ? (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                Faltam dados para gerar a autorização: {m.falta || "confira na planilha"}. Complete na planilha que o PDF é gerado sozinho.
              </p>
            ) : (
              <p className="mt-3 text-sm text-slate-700">
                Autorização {m.resumo}.
                {m.firmaReconhecida ? (
                  <span className="mt-1 flex items-center gap-1.5 font-semibold text-amber-800"><Stamp className="size-4" aria-hidden /> Precisa de firma reconhecida em cartório.</span>
                ) : null}
              </p>
            )}

            {m.vinculo ? (
              <p className="mt-2 text-xs text-slate-500">{m.ehContratante ? "Viaja com: " : "O contratante é: "}<strong className="font-semibold text-slate-700">{m.vinculo}</strong></p>
            ) : null}

            <div className="mt-3 rounded-lg bg-white p-3 ring-1 ring-orange-100">
              <p className="mb-2 text-xs font-semibold text-slate-600">
                {r ? `Quem assina${r.ehContratante ? " (o próprio contratante)" : ""}` : "Responsável"}
              </p>
              {r ? (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                  <Dado rotulo="Nome" valor={r.nome} />
                  <Dado rotulo="É" valor={r.papel} />
                  <Dado rotulo="CPF" valor={r.cpf} />
                  <Dado rotulo="RG" valor={r.rg} />
                  <Dado rotulo="Nascimento" valor={r.nascimento} />
                  <Dado rotulo="Telefone" valor={r.telefone} />
                  <Dado rotulo="E-mail" valor={r.email} largo />
                </dl>
              ) : (
                <p className="text-sm text-slate-500">Dados do responsável ainda não informados.</p>
              )}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {m.pdfUrl ? (
                <a href={m.pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-primaria px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110">
                  <FileText className="size-3.5" aria-hidden /> Abrir autorização (PDF)
                </a>
              ) : null}
              {wa ? (
                <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                  <MessageCircle className="size-3.5" aria-hidden /> WhatsApp do responsável
                </a>
              ) : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}
