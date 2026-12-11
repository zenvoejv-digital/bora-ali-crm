import {
  CalendarDays,
  ChartColumn,
  FileText,
  LayoutDashboard,
  MessageSquareText,
  Settings,
  ShieldCheck,
  SquareKanban,
  TicketsPlane,
  TreePalm,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { ModuloId } from "@/lib/permissoes";

export const ICONES_MODULOS: Record<ModuloId, LucideIcon> = {
  dashboard: LayoutDashboard,
  funil: SquareKanban,
  leads: UserPlus,
  clientes: Users,
  orcamentos: FileText,
  pacotes: TreePalm,
  reservas: TicketsPlane,
  agenda: CalendarDays,
  atendimentos: MessageSquareText,
  financeiro: Wallet,
  relatorios: ChartColumn,
  usuarios: ShieldCheck,
  configuracoes: Settings,
};
