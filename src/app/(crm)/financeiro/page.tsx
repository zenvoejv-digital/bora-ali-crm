import type { Metadata } from "next";
import { ModuloEmBreve } from "@/components/modulo-em-breve";
import { getModulo } from "@/lib/permissoes";

export const metadata: Metadata = { title: getModulo("financeiro").titulo };

export default function Page() {
  return <ModuloEmBreve id="financeiro" />;
}
