import type { ReactNode } from "react";

export function CabecalhoPagina({
  titulo,
  descricao,
  acoes,
}: {
  titulo: string;
  descricao?: string;
  acoes?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{titulo}</h1>
        {descricao ? <p className="mt-1.5 max-w-2xl text-sm text-slate-500">{descricao}</p> : null}
      </div>
      {acoes ? <div className="flex gap-2">{acoes}</div> : null}
    </div>
  );
}
