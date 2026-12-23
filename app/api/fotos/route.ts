import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/servidor";

export const dynamic = "force-dynamic";

type Anexo = { code?: string; filePath?: string; image?: boolean; contentType?: string; createdOn?: number };
type Detalhe = { id?: number; attachments?: Anexo[] };

/**
 * Recebe do n8n os detalhes das visitas (só id + anexos) e guarda os endereços das fotos.
 *
 * Chamada: POST /api/fotos?conta=rinaldo
 *   header  x-sync-secret: <SYNC_SECRET>
 *   corpo   { detalhes: [ { id: <id da visita>, attachments: [ { filePath, image, code, createdOn } ] } ] }
 */
export async function POST(req: NextRequest) {
  const segredo = process.env.SYNC_SECRET;
  if (!segredo || req.headers.get("x-sync-secret") !== segredo) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }
  const conta = (req.nextUrl.searchParams.get("conta") || "").trim().toLowerCase();
  if (!conta) return NextResponse.json({ erro: "informe ?conta=" }, { status: 400 });

  let corpo: { detalhes?: Detalhe[] };
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ erro: "JSON inválido" }, { status: 400 });
  }
  const detalhes = Array.isArray(corpo.detalhes) ? corpo.detalhes : [];

  const db = supabaseAdmin();
  let atualizados = 0;
  let semFoto = 0;
  for (const d of detalhes) {
    if (!d?.id) continue;
    const urls = fotosDoDetalhe(d);
    if (urls.length === 0) semFoto++;
    const { error } = await db
      .from("visitas")
      .update({ foto_url: urls[0] ?? null, fotos: urls })
      .eq("conta", conta)
      .eq("visit_id", d.id);
    if (error) {
      console.error(error);
      return NextResponse.json({ erro: error.message }, { status: 500 });
    }
    atualizados++;
  }
  return NextResponse.json({ conta, recebidos: detalhes.length, atualizados, semFoto });
}

/** Endereços das fotos do móvel: as do orçamento primeiro, depois qualquer outra imagem */
function fotosDoDetalhe(d: Detalhe): string[] {
  const imagens = (d.attachments ?? []).filter(
    (a) => a.filePath?.startsWith("https://") && (a.image || a.contentType?.startsWith("image/")),
  );
  const ordem = (a: Anexo) => (a.code === "PUBLIC_BUDGET_DETAILS" ? 0 : 1);
  imagens.sort((a, b) => ordem(a) - ordem(b) || (a.createdOn ?? 0) - (b.createdOn ?? 0));
  return [...new Set(imagens.map((a) => a.filePath as string))];
}
