import Link from "@/components/link";
import { BellRing, Check } from "lucide-react";
import { quandoRelativo, type ResumoLembretes } from "@/lib/lembretes";
import { concluirItem } from "@/app/(crm)/agenda/actions";

/** Faixa no topo da Agenda e dos Atendimentos com o que venceu ou vence hoje. */
export function AvisoLembretes({ resumo, so }: { resumo: ResumoLembretes; so?: "retornos" }) {
  const filtro = so === "retornos" ? (l: { atendimentoId: number | null }) => !!l.atendimentoId : () => true;
  const vencidos = resumo.vencidos.filter(filtro);
  const hoje = resumo.hoje.filter(filtro);
  if (!vencidos.length && !hoje.length) return null;
  const agora = new Date(resumo.geradoEm);
  const nome = so === "retornos" ? "retorno" : "lembrete";
  const lista = [...vencidos.map((l) => ({ l, vencido: true })), ...hoje.map((l) => ({ l, vencido: false }))];

  return (
    <section
      role="status"
      aria-label={`${nome}s vencidos e de hoje`}
      className={`mb-6 rounded-2xl border p-4 ${vencidos.length ? "border-red-200 bg-red-50" : "border-[color-mix(in_srgb,var(--cor-primaria)_20%,white)] bg-[color-mix(in_srgb,var(--cor-primaria)_5%,white)]"}`}
    >
      <p className={`flex items-center gap-2 text-sm font-semibold ${vencidos.length ? "text-red-800" : "text-primaria"}`}>
        <BellRing className="size-4" aria-hidden />
        {[
          vencidos.length ? `${vencidos.length} ${nome}${vencidos.length > 1 ? "s" : ""} com prazo vencido` : null,
          hoje.length ? `${hoje.length} para hoje` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <ul className="mt-2 divide-y divide-black/5">
        {lista.slice(0, 6).map(({ l, vencido }) => (
          <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
            <span className="min-w-0">
              <span className="font-medium text-slate-900">{l.titulo}</span>
              <span className="text-xs text-slate-600">
                {" · "}
                <span className={vencido ? "font-semibold text-red-700" : "text-primaria"}>{quandoRelativo(l.quando, agora)}</span>
                {l.cliente ? ` · ${l.cliente}` : ""}
                {!l.meu && l.responsavel ? ` · ${l.responsavel}` : ""}
              </span>
            </span>
            <form action={concluirItem}>
              <input type="hidden" name="id" value={l.id} />
              <button className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
                <Check className="size-3.5 text-emerald-600" aria-hidden /> Feito
              </button>
            </form>
          </li>
        ))}
      </ul>
      {lista.length > 6 ? (
        <Link href="/agenda" className="mt-1 inline-block text-xs font-medium text-slate-700 underline">
          Ver todos os {lista.length} na agenda
        </Link>
      ) : null}
    </section>
  );
}
