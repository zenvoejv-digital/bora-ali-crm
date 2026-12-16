/** Possível cliente repetido: mesmo CPF, ou mesmo nome com mesmo nascimento ou telefone (puro). */
import { soDigitos } from "@/lib/cpf";

export type ClienteParaComparar = {
  id: number;
  nome: string;
  cpf: string | null;
  nascimento: string | null;
  telefone: string | null;
  email?: string | null;
};

export const normalizarNome = (n: string | null | undefined) =>
  (n ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();

/** Telefone sem o 55 e sem o 9 extra, para comparar (11 98765-4321 = 1187654321). */
export function telefoneComparavel(t: string | null | undefined): string {
  let d = soDigitos(t);
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11 && d[2] === "9") d = d.slice(0, 2) + d.slice(3);
  return d.length >= 10 ? d : "";
}

export type Duplicado = { cliente: ClienteParaComparar; motivo: string };

export function possiveisDuplicados(novo: Omit<ClienteParaComparar, "id">, existentes: ClienteParaComparar[]): Duplicado[] {
  const nome = normalizarNome(novo.nome);
  const cpf = soDigitos(novo.cpf);
  const tel = telefoneComparavel(novo.telefone);
  const saida: Duplicado[] = [];
  for (const c of existentes) {
    if (cpf.length === 11 && soDigitos(c.cpf) === cpf) {
      saida.push({ cliente: c, motivo: "mesmo CPF" });
      continue;
    }
    const mesmoNome = !!nome && normalizarNome(c.nome) === nome;
    const mesmoNasc = !!novo.nascimento && c.nascimento === novo.nascimento;
    const mesmoTel = !!tel && telefoneComparavel(c.telefone) === tel;
    if (mesmoNome && (mesmoNasc || mesmoTel)) saida.push({ cliente: c, motivo: mesmoNasc ? "mesmo nome e nascimento" : "mesmo nome e telefone" });
    else if (mesmoNome && !novo.nascimento && !tel) saida.push({ cliente: c, motivo: "mesmo nome" });
    else if (mesmoTel && mesmoNasc) saida.push({ cliente: c, motivo: "mesmo telefone e nascimento" });
  }
  return saida;
}

/** Grupos de clientes que parecem ser a mesma pessoa, já cadastrados. */
export function gruposDuplicados(clientes: ClienteParaComparar[]): ClienteParaComparar[][] {
  const vistos = new Set<number>();
  const grupos: ClienteParaComparar[][] = [];
  for (const c of clientes) {
    if (vistos.has(c.id)) continue;
    const outros = clientes.filter((o) => o.id !== c.id && !vistos.has(o.id));
    const iguais = possiveisDuplicados(c, outros).map((d) => d.cliente);
    if (iguais.length) {
      const g = [c, ...iguais];
      g.forEach((x) => vistos.add(x.id));
      grupos.push(g);
    }
  }
  return grupos;
}
