/** Telefones da viagem separados por ponto de embarque, para criar os grupos no WhatsApp. Puro. */
import { normalizarEmbarque } from "@/lib/embarques";
import { primeiroNome, telefoneWhatsApp } from "@/lib/whatsapp";

export type PassageiroGrupo = {
  codigo: string; contratante: boolean; nome: string; telefone: string; embarque: string; embarqueGrupo: string; status: string;
};
export type ContatoGrupo = { telefone: string; nome: string; pessoas: string[] };
export type GrupoEmbarque = { ponto: string; curto: string; contatos: ContatoGrupo[]; semTelefone: string[] };

export const SEM_PONTO = "Sem ponto de embarque";
export const aguardandoSinal = (status: string) => /^aguardando/i.test(status.trim());

/** "Salto · Rodoviária · Rua X, 10 · 05:30" → "Salto · Rodoviária": o mesmo ponto escrito com ou sem rua/horário é um grupo só. */
function pontoDe(p: PassageiroGrupo): string {
  const partes = normalizarEmbarque(p.embarque || p.embarqueGrupo).split(" · ").filter((x) => x && !/^\d{2}:\d{2}$/.test(x));
  return partes.slice(0, 2).join(" · ") || SEM_PONTO;
}

/** Um contato por telefone em cada ponto (acompanhante costuma repetir o número do contratante). */
export function gruposDeEmbarque(passageiros: PassageiroGrupo[]): GrupoEmbarque[] {
  const pontos = new Map<string, PassageiroGrupo[]>();
  for (const p of passageiros) pontos.set(pontoDe(p), [...(pontos.get(pontoDe(p)) ?? []), p]);
  return [...pontos]
    .map(([ponto, pax]) => {
      const contatos = new Map<string, ContatoGrupo>();
      const comContato = new Set<string>();
      // contratante primeiro: é o nome dele que fica no contato
      for (const p of [...pax].sort((a, b) => Number(b.contratante) - Number(a.contratante))) {
        const telefone = telefoneWhatsApp(p.telefone);
        if (!telefone) continue;
        comContato.add(p.codigo);
        const c = contatos.get(telefone);
        if (c) c.pessoas.push(p.nome);
        else contatos.set(telefone, { telefone, nome: p.nome, pessoas: [p.nome] });
      }
      return {
        ponto,
        curto: ponto.replace(/ · /g, " "),
        contatos: [...contatos.values()].sort((a, b) => a.nome.localeCompare(b.nome)),
        // só avisa quando ninguém da reserva naquele ponto tem número que funcione
        semTelefone: pax.filter((p) => !telefoneWhatsApp(p.telefone) && !comContato.has(p.codigo)).map((p) => p.nome),
      };
    })
    .sort((a, b) => a.ponto.localeCompare(b.ponto));
}

/** Nome do grupo e também o começo do nome de cada contato: é o que o gestor busca no WhatsApp. */
export function nomeDoGrupo(destino: string, dataIda: string, curto: string): string {
  const [, mes, dia] = dataIda.split("-");
  return [destino.trim(), mes && dia ? `${dia}/${mes}` : "", curto].filter(Boolean).join(" ");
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

export function mensagemConvite(o: { nome: string; destino: string; dataIda: string; ponto: string; link: string }): string {
  const [, mes, dia] = o.dataIda.split("-");
  const n = primeiroNome(o.nome);
  return `Olá${n ? `, ${n}` : ""}! Aqui é da Bora Ali Excursões 💙🧡\n\nEste é o grupo da viagem para *${o.destino}*${dia ? ` (${dia}/${mes})` : ""}${o.ponto === SEM_PONTO ? "" : `, embarque em *${o.ponto}*`}. Toque no link para entrar:\n${o.link}`;
}

export function nomeDoArquivo(grupo: string): string {
  return `${grupo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase()}.vcf`;
}
