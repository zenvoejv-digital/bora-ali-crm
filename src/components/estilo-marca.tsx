import { cssDaMarca, type Marca } from "@/lib/marca";

/** Injeta as cores da marca como variáveis CSS. As cores já vêm validadas (#RRGGBB). */
export function EstiloMarca({ marca }: { marca: Marca }) {
  return <style dangerouslySetInnerHTML={{ __html: cssDaMarca(marca) }} />;
}
