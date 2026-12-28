import Link from "@/components/link";
import { TriangleAlert } from "lucide-react";
import type { PassageiroParaComparar } from "@/lib/duplicados";

/** Aviso de passageiro que aparece mais de uma vez na mesma viagem. */
export function AvisoPassageirosRepetidos({ grupos }: { grupos: PassageiroParaComparar[][] }) {
  if (!grupos.length) return null;
  return (
    <div role="alert" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 print:hidden">
      <p className="flex items-center gap-1.5 font-semibold">
        <TriangleAlert className="size-4" aria-hidden />
        {grupos.length === 1 ? "1 passageiro aparece repetido nesta viagem" : `${grupos.length} passageiros aparecem repetidos nesta viagem`}
      </p>
      <ul className="mt-2 space-y-1">
        {grupos.map((g) => (
          <li key={`${g[0].codigo}-${g[0].nome}`}>
            <b>{g[0].nome}</b>
            {g[0].cpf ? ` (CPF ${g[0].cpf})` : g[0].nascimento ? ` (nasc. ${g[0].nascimento})` : ""}: {g.length} vezes, nas reservas{" "}
            {[...new Set(g.map((p) => p.codigo))].map((c, i) => (
              <span key={c}>
                {i ? ", " : ""}
                <Link href={`/reservas/${encodeURIComponent(c)}`} className="font-medium underline">{c}</Link>
              </span>
            ))}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-amber-800">Confira se não é a mesma pessoa reservada duas vezes. Se for, cancele a reserva repetida.</p>
    </div>
  );
}
