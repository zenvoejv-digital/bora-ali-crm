/** Telefones da viagem inteira, para criar o grupo no WhatsApp. Puro. */
import { primeiroNome, telefoneWhatsApp } from "@/lib/whatsapp";

export type PassageiroGrupo = { codigo: string; contratante: boolean; nome: string; telefone: string; status: string };
export type ContatoGrupo = { telefone: string; nome: string; pessoas: string[] };

export const aguardandoSinal = (status: string) => /^aguardando/i.test(status.trim());

/** Um contato por telefone na viagem toda (acompanhante costuma repetir o número do contratante). */
export function contatosDaViagem(passageiros: PassageiroGrupo[]): { contatos: ContatoGrupo[]; semTelefone: string[] } {
  const contatos = new Map<string, ContatoGrupo>();
  const comContato = new Set<string>();
  // contratante primeiro: é o nome dele que fica no contato
  for (const p of [...passageiros].sort((a, b) => Number(b.contratante) - Number(a.contratante))) {
    const telefone = telefoneWhatsApp(p.telefone);
    if (!telefone) continue;
    comContato.add(p.codigo);
    const c = contatos.get(telefone);
    if (c) c.pessoas.push(p.nome);
    else contatos.set(telefone, { telefone, nome: p.nome, pessoas: [p.nome] });
  }
  return {
    contatos: [...contatos.values()].sort((a, b) => a.nome.localeCompare(b.nome)),
    // só avisa quando ninguém da reserva tem número que funcione
    semTelefone: passageiros.filter((p) => !telefoneWhatsApp(p.telefone) && !comContato.has(p.codigo)).map((p) => p.nome),
  };
}

/** "Ilhabela 02/01": nome do grupo e começo do nome de cada contato (é o que o gestor busca no WhatsApp). */
export function nomeDoGrupo(destino: string, dataIda: string): string {
  const [, mes, dia] = dataIda.split("-");
  return [destino.trim(), mes && dia ? `${dia}/${mes}` : ""].filter(Boolean).join(" ");
}

/** "5511987654321" → "+55 11 98765-4321" */
export function telefoneLegivel(t: string): string {
  return `+${t.slice(0, 2)} ${t.slice(2, 4)} ${t.slice(4, -4)}-${t.slice(-4)}`;
}

const escapar = (t: string) => t.replace(/\\/g, "\\\\").replace(/\r?\n/g, " ").replace(/([,;])/g, "\\$1");

/** Arquivo de contatos (vCard 3.0) que o Android e o iPhone importam de uma vez. */
export function arquivoContatos(grupo: string, contatos: ContatoGrupo[]): string {
  return contatos
    .map((c) => {
      const nome = escapar(`${grupo} - ${c.nome.trim()}`);
      return ["BEGIN:VCARD", "VERSION:3.0", `N:;${nome};;;`, `FN:${nome}`, `TEL;TYPE=CELL:+${c.telefone}`, "END:VCARD", ""].join("\r\n");
    })
    .join("");
}

/** Só o endereço de convite do WhatsApp (o gestor cola a mensagem inteira às vezes). */
export function linkDoGrupo(texto: string): string {
  return /https:\/\/chat\.whatsapp\.com\/(?:invite\/)?[A-Za-z0-9_-]{10,}/.exec(texto)?.[0] ?? "";
}

export function mensagemConvite(o: { nome: string; destino: string; dataIda: string; link: string }): string {
  const [, mes, dia] = o.dataIda.split("-");
  const n = primeiroNome(o.nome);
  return `Olá${n ? `, ${n}` : ""}! Aqui é da Bora Ali Excursões 💙🧡\n\nEste é o grupo da viagem para *${o.destino}*${dia ? ` (${dia}/${mes})` : ""}. Toque no link para entrar:\n${o.link}`;
}

export function nomeDoArquivo(grupo: string): string {
  return `${grupo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase()}.vcf`;
}
