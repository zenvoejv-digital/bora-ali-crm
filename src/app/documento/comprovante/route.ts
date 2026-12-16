import { acessoAoDocumento } from "@/lib/documento-acesso";
import { lerArquivo, type ComprovanteGuardado } from "@/lib/reserva-servidor";

export const dynamic = "force-dynamic";

/** Arquivo do comprovante (i = posição na lista; sem i, o último). Só a equipe abre. */
export async function GET(req: Request) {
  const a = await acessoAoDocumento(req);
  if (a instanceof Response) return a;
  if (!a.equipe) return new Response("Só a equipe da Bora Ali abre o comprovante.", { status: 403 });
  const c = a.linhas.find((l) => /^Contratante/.test(l.tipo ?? ""));
  const lista = (Array.isArray(c?.dados._crm_comprovantes) ? c?.dados._crm_comprovantes : []) as ComprovanteGuardado[];
  const iTxt = new URL(req.url).searchParams.get("i");
  const item = iTxt != null ? lista[Number(iTxt)] : lista.at(-1);
  if (!item) return new Response("Nenhum comprovante.", { status: 404 });
  const arq = await lerArquivo(a.admin, item.caminho);
  if (!arq) return new Response("Arquivo não encontrado.", { status: 404 });
  return new Response(arq.bytes, { headers: { "Content-Type": item.tipo || arq.tipo, "Cache-Control": "private, no-store", "Content-Disposition": `inline; filename="comprovante-${a.codigo}.${item.caminho.split(".").pop()}"` } });
}
