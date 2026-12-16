/** CPF: limpeza, máscara e conferência dos dígitos verificadores (puro). */

export const soDigitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

export function formatarCpf(v: string | null | undefined): string {
  const d = soDigitos(v).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

function dv(cpf: string, n: number) {
  let s = 0;
  for (let i = 0; i < n; i++) s += Number(cpf[i]) * (n + 1 - i);
  const r = (s * 10) % 11;
  return r === 10 ? 0 : r;
}

export function cpfValido(v: string | null | undefined): boolean {
  const cpf = soDigitos(v);
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  return dv(cpf, 9) === Number(cpf[9]) && dv(cpf, 10) === Number(cpf[10]);
}

export type EstadoCpf = "vazio" | "incompleto" | "ok" | "invalido";

/** Para o aviso enquanto digita. */
export function diagnosticoCpf(v: string | null | undefined): { estado: EstadoCpf; mensagem: string } {
  const d = soDigitos(v);
  if (!d) return { estado: "vazio", mensagem: "" };
  if (d.length < 11) return { estado: "incompleto", mensagem: `Faltam ${11 - d.length} número${11 - d.length === 1 ? "" : "s"}.` };
  if (d.length > 11) return { estado: "invalido", mensagem: "CPF tem 11 números; sobrou algum." };
  if (/^(\d)\1{10}$/.test(d)) return { estado: "invalido", mensagem: "CPF com todos os números iguais não existe." };
  if (!cpfValido(d)) {
    return {
      estado: "invalido",
      mensagem: "Este CPF não confere: os 2 últimos números não batem com os 9 primeiros. Provavelmente algum número foi digitado errado.",
    };
  }
  return { estado: "ok", mensagem: "CPF confere." };
}

/** "123.***.***-09": para listas, sem expor o CPF inteiro. */
export function cpfMascarado(v: string | null | undefined): string {
  const d = soDigitos(v);
  return d.length === 11 ? `${d.slice(0, 3)}.***.***-${d.slice(9)}` : "";
}
