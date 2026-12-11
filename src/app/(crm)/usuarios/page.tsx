import type { Metadata } from "next";
import { ModuloEmBreve } from "@/components/modulo-em-breve";
import { getModulo } from "@/lib/permissoes";

export const metadata: Metadata = { title: getModulo("usuarios").titulo };

export default function Page() {
  return <ModuloEmBreve id="usuarios" />;
}
