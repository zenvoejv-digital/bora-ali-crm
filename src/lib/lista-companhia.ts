/** Lista que vai para a companhia de ônibus (Excel editável, com RG). Puro. */
import { ocupaBanco } from "@/lib/embarque";
import type { AbaPlanilha } from "@/lib/xlsx";

export type PaxCompanhia = { nome: string; rg: string; cpf: string; nascimento: string; telefone: string; embarque: string; embarqueGrupo: string; assento: string; colo: boolean; monitor?: boolean };
export type GrupoCompanhia = { onibus: 1 | 2 | null; linhas: PaxCompanhia[] };

export function abasCompanhia(destino: string, data: string, grupos: GrupoCompanhia[], dois: boolean): AbaPlanilha[] {
  return grupos.filter((g) => g.linhas.length || !dois).map((g) => {
    const total = g.linhas.filter(ocupaBanco).length;
    const colo = g.linhas.length - total;
    const nome = !dois ? "Passageiros" : g.onibus ? `Ônibus ${g.onibus}` : "Sem ônibus";
    let n = 0;
    return {
      nome,
      titulo: "Bora Ali Excursões - Lista de passageiros",
      subtitulo: [`Destino: ${destino}`, `Data: ${data}`, dois ? nome : "", `Total: ${total} passageiro${total === 1 ? "" : "s"}${colo ? ` + ${colo} de colo` : ""}`].filter(Boolean).join("   |   "),
      colunas: [
        { titulo: "Nº", largura: 6, centro: true }, { titulo: "Assento", largura: 10, centro: true }, { titulo: "Nome completo", largura: 42, obrigatoria: true },
        { titulo: "RG", largura: 18, obrigatoria: true }, { titulo: "CPF", largura: 18, obrigatoria: true }, { titulo: "Nascimento", largura: 14, obrigatoria: true },
        { titulo: "Telefone", largura: 19 }, { titulo: "Embarque", largura: 34 },
      ],
      linhas: g.linhas.map((p) => [ocupaBanco(p) ? ++n : "Colo", p.assento, p.monitor ? `${p.nome} (MONITOR)` : p.nome, p.rg.trim(), p.cpf, p.nascimento, p.telefone, p.embarque || p.embarqueGrupo]),
    };
  });
}

/** "Lista onibus Boraceia 02-01.xlsx": sem acento nem símbolo que o Windows ou o WhatsApp recusem. */
export const nomeArquivoCompanhia = (destino: string, data: string, onibus: 0 | 1 | 2) =>
  `${["Lista onibus", destino, data.replace(/\//g, "-"), onibus ? `onibus ${onibus}` : ""].filter(Boolean).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w .-]/g, " ").replace(/\s+/g, " ").trim()}.xlsx`;
