import { acessoAoDocumento, htmlResp } from "@/lib/documento-acesso";
import { lerArquivo } from "@/lib/reserva-servidor";

export const dynamic = "force-dynamic";

/** Contrato assinado (guardado no CRM). Para salvar em PDF: botão "Salvar em PDF / imprimir". */
export async function GET(req: Request) {
  const a = await acessoAoDocumento(req);
  if (a instanceof Response) return a;
  const c = a.linhas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  const caminho = String(c?.dados._crm_contrato_arquivo ?? "");
  if (!caminho) {
    const daPlanilha = String(c?.dados._contrato_url ?? "");
    if (daPlanilha) return Response.redirect(daPlanilha, 302);
    return new Response("Este contrato ainda não foi assinado.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const arq = await lerArquivo(a.admin, caminho);
  if (!arq) return new Response("Arquivo não encontrado.", { status: 404 });
  return htmlResp(new TextDecoder().decode(arq.bytes));
}
