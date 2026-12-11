export type Marca = {
  nomeEmpresa: string;
  corPrimaria: string;
  corSecundaria: string;
  logoUrl: string | null;
};

export const MARCA_PADRAO: Marca = {
  nomeEmpresa: "Bora Ali Excursões",
  corPrimaria: "#0A4D8C",
  corSecundaria: "#F47B20",
  logoUrl: "/logo-bora-ali.jpg",
};

const HEX = /^#[0-9A-Fa-f]{6}$/;

/** Só aceita cor no formato #RRGGBB; qualquer outra coisa volta ao padrão (evita injeção de CSS). */
export function corSegura(valor: unknown, padrao: string): string {
  return typeof valor === "string" && HEX.test(valor) ? valor : padrao;
}

/** Só aceita logo por https ou caminho interno. */
export function logoSegura(valor: unknown, padrao: string | null): string | null {
  if (typeof valor !== "string" || valor.trim() === "") return padrao;
  if (valor.startsWith("/") && !valor.startsWith("//")) return valor;
  try {
    const u = new URL(valor);
    return u.protocol === "https:" ? u.toString() : padrao;
  } catch {
    return padrao;
  }
}

export function normalizarMarca(row: Record<string, unknown> | null | undefined): Marca {
  if (!row) return MARCA_PADRAO;
  return {
    nomeEmpresa:
      typeof row.nome_empresa === "string" && row.nome_empresa.trim()
        ? row.nome_empresa.trim().slice(0, 80)
        : MARCA_PADRAO.nomeEmpresa,
    corPrimaria: corSegura(row.cor_primaria, MARCA_PADRAO.corPrimaria),
    corSecundaria: corSegura(row.cor_secundaria, MARCA_PADRAO.corSecundaria),
    logoUrl: logoSegura(row.logo_url, MARCA_PADRAO.logoUrl),
  };
}

/** Variáveis CSS que o Tailwind usa (bg-primaria, text-secundaria, ...). */
export function cssDaMarca(m: Marca): string {
  return `:root{--cor-primaria:${m.corPrimaria};--cor-secundaria:${m.corSecundaria};}`;
}
