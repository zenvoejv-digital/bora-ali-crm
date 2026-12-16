export const PAPEIS = ["admin", "gestor", "vendedor"] as const;
export type Papel = (typeof PAPEIS)[number];

export const NOME_PAPEL: Record<Papel, string> = {
  admin: "Administrador",
  gestor: "Gestor",
  vendedor: "Vendedor",
};

export type ModuloId =
  | "dashboard"
  | "clientes"
  | "funil"
  | "leads"
  | "orcamentos"
  | "pacotes"
  | "reservas"
  | "financeiro"
  | "agenda"
  | "atendimentos"
  | "relatorios"
  | "usuarios"
  | "configuracoes";

export type Modulo = {
  id: ModuloId;
  titulo: string;
  href: string;
  grupo: "Comercial" | "Operação" | "Gestão";
  descricao: string;
  papeis: readonly Papel[];
};

const TODOS = PAPEIS;
const GESTAO: readonly Papel[] = ["admin", "gestor"];
const SO_ADMIN: readonly Papel[] = ["admin"];

/** Fonte única dos módulos: alimenta o menu lateral e a checagem de acesso das páginas. */
export const MODULOS: readonly Modulo[] = [
  { id: "dashboard", titulo: "Dashboard", href: "/", grupo: "Comercial", papeis: TODOS,
    descricao: "Indicadores comerciais e financeiros da agência." },
  { id: "funil", titulo: "Funil de vendas", href: "/funil", grupo: "Comercial", papeis: TODOS,
    descricao: "Kanban das negociações, de Novos Leads a Fechado." },
  { id: "leads", titulo: "Leads", href: "/leads", grupo: "Comercial", papeis: TODOS,
    descricao: "Pedidos de orçamento do site e contatos novos, com origem e UTMs." },
  { id: "clientes", titulo: "Clientes", href: "/clientes", grupo: "Comercial", papeis: TODOS,
    descricao: "Cadastro único de clientes, com viagens feitas e histórico." },
  { id: "orcamentos", titulo: "Orçamentos", href: "/orcamentos", grupo: "Comercial", papeis: TODOS,
    descricao: "Orçamentos e propostas em PDF para enviar ao cliente." },
  { id: "pacotes", titulo: "Agenda de viagens", href: "/pacotes", grupo: "Operação", papeis: TODOS,
    descricao: "Viagens à venda no site: datas, preços, vagas, fotos e regras de criança." },
  { id: "reservas", titulo: "Reservas e viagens", href: "/reservas", grupo: "Operação", papeis: TODOS,
    descricao: "Reservas vindas da planilha do site e viagens programadas." },
  { id: "agenda", titulo: "Agenda", href: "/agenda", grupo: "Operação", papeis: TODOS,
    descricao: "Compromissos, retornos e lembretes da equipe." },
  { id: "atendimentos", titulo: "Atendimentos", href: "/atendimentos", grupo: "Operação", papeis: TODOS,
    descricao: "Histórico de contatos com cada cliente, incluindo WhatsApp." },
  { id: "financeiro", titulo: "Financeiro", href: "/financeiro", grupo: "Gestão", papeis: GESTAO,
    descricao: "Recebimentos, pagamentos e comissões dos vendedores." },
  { id: "relatorios", titulo: "Relatórios", href: "/relatorios", grupo: "Gestão", papeis: GESTAO,
    descricao: "Vendas por período, origem, vendedor e destino." },
  { id: "usuarios", titulo: "Usuários", href: "/usuarios", grupo: "Gestão", papeis: SO_ADMIN,
    descricao: "Equipe, papéis (admin, gestor, vendedor) e distribuição de leads." },
  { id: "configuracoes", titulo: "Configurações", href: "/configuracoes", grupo: "Gestão", papeis: SO_ADMIN,
    descricao: "Nome, logo e cores do CRM; privacidade (LGPD)." },
];

export function isPapel(v: unknown): v is Papel {
  return typeof v === "string" && (PAPEIS as readonly string[]).includes(v);
}

export function podeAcessar(papel: Papel, modulo: ModuloId): boolean {
  const m = MODULOS.find((x) => x.id === modulo);
  return Boolean(m && m.papeis.includes(papel));
}

export function modulosDoPapel(papel: Papel): Modulo[] {
  return MODULOS.filter((m) => m.papeis.includes(papel));
}

export function getModulo(id: ModuloId): Modulo {
  const m = MODULOS.find((x) => x.id === id);
  if (!m) throw new Error(`Módulo desconhecido: ${id}`);
  return m;
}
