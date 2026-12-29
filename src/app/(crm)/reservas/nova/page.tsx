import type { Metadata } from "next";
import Link from "@/components/link";
import { ArrowLeft } from "lucide-react";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";
import { exigirModulo } from "@/lib/sessao";
import { agendaPublica } from "@/lib/viagens-servidor";
import { paraSite } from "@/lib/viagens";
import { FormReservaLoja, type ViagemLoja } from "./form";
import { formatoData } from "@/lib/intl";

export const metadata: Metadata = { title: "Nova reserva na loja" };
export const dynamic = "force-dynamic";

export default async function NovaReservaLojaPage() {
  await exigirModulo("reservas");
  const hoje = formatoData("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const ag = await agendaPublica(hoje);
  const viagens: ViagemLoja[] = (ag?.viagens ?? []).map((v) => {
    const s = paraSite(v);
    const vagas = s.vagas && s.vagas > 0 ? s.vagas : null;
    return {
      id: s.id, destino: s.destino, data: s.data, dia: s.dia, valor: s.valor, dataIda: s.dataIda, criancas: s.criancas,
      embarques: s.embarques, restam: vagas == null ? null : Math.max(0, vagas - (ag?.ocupadas[s.id] ?? 0)), vagas,
    };
  });

  return (
    <>
      <Link href="/reservas" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-primaria">
        <ArrowLeft className="size-4" aria-hidden /> Reservas
      </Link>
      <CabecalhoPagina
        titulo="Nova reserva na loja"
        descricao="Cadastro feito pela equipe com o cliente na loja física. Entra como as reservas do site: conta nas vagas da viagem, vai para a planilha e fica marcada como Loja. Depois de salvar, marque o pagamento e mande o contrato para o WhatsApp do cliente."
      />
      <FormReservaLoja viagens={viagens} />
    </>
  );
}
