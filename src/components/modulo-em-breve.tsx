import { Construction } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { ICONES_MODULOS } from "@/components/icones-modulos";
import { exigirModulo } from "@/lib/sessao";
import { getModulo, type ModuloId } from "@/lib/permissoes";

/** Página provisória de um módulo: já protegida por papel, conteúdo vem nas próximas etapas. */
export async function ModuloEmBreve({ id }: { id: ModuloId }) {
  await exigirModulo(id);
  const m = getModulo(id);
  const Icone = ICONES_MODULOS[id];

  return (
    <>
      <CabecalhoPagina titulo={m.titulo} descricao={m.descricao} />
      <div className="cartao flex flex-col items-center px-6 py-16 text-center">
        <div className="relative mb-5">
          <div className="grid size-16 place-items-center rounded-2xl bg-primaria/10 text-primaria">
            <Icone className="size-8" aria-hidden />
          </div>
          <span className="absolute -bottom-1.5 -right-1.5 grid size-7 place-items-center rounded-full bg-secundaria text-white ring-4 ring-white">
            <Construction className="size-3.5" aria-hidden />
          </span>
        </div>
        <h2 className="text-lg font-semibold text-slate-900">Módulo em construção</h2>
        <p className="mt-1 max-w-md text-sm text-slate-500">
          A estrutura e o acesso já estão prontos. As funções deste módulo entram nas próximas etapas.
        </p>
      </div>
    </>
  );
}
