import { Cake } from "lucide-react";
import type { DescontoAniversario } from "@/lib/desconto-aniversario";
import { formatarMoeda } from "@/lib/formato";

const pct = "10%";

/** Selo curto ao lado do valor: explica por que o total da reserva é menor. Só aparece se o desconto foi dado. */
export function SeloAniversario({ descontos, className = "" }: { descontos: DescontoAniversario[]; className?: string }) {
  const dados = descontos.filter((x) => x.situacao === "aplicado");
  if (!dados.length) return null;
  const total = dados.reduce((s, x) => s + x.desconto, 0);
  return (
    <span className={`selo bg-pink-100 text-pink-800 ${className}`} title={dados.map((x) => `${x.nome}${x.dia ? ` (${x.dia})` : ""}: de ${formatarMoeda(x.cheio)} por ${formatarMoeda(x.valor)}`).join("\n")}>
      <Cake className="size-3" aria-hidden /> {pct} aniversário · −{formatarMoeda(total)}
    </span>
  );
}

/** Aviso completo dentro da reserva: quem é o aniversariante, quanto era e quanto ficou. */
export function AvisoAniversario({ descontos }: { descontos: DescontoAniversario[] }) {
  if (!descontos.length) return null;
  return (
    <ul className="mt-3 space-y-2" aria-label="Aniversariante do mês">
      {descontos.map((x) => (
        <li key={x.ordem} className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${x.situacao === "aplicado" ? "bg-pink-50 text-pink-900" : "bg-amber-50 text-amber-900"}`}>
          <Cake className="mt-px size-4 shrink-0" aria-hidden />
          <span>
            <b>{x.nome}</b> faz aniversário no mês da viagem{x.dia ? ` (${x.dia})` : ""}.{" "}
            {x.situacao === "aplicado" ? (
              <>Valor menor pelos <b>{pct} de aniversariante</b>: de {formatarMoeda(x.cheio)} por <b>{formatarMoeda(x.valor)}</b> (desconto de {formatarMoeda(x.desconto)}).</>
            ) : x.situacao === "nao" ? (
              <>Os {pct} <b>não foram descontados</b>: está com o valor cheio, {formatarMoeda(x.valor)}.</>
            ) : (
              <>Confira se os {pct} foram descontados: o valor está em {formatarMoeda(x.valor)}.</>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
