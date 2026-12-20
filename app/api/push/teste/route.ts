import { NextRequest, NextResponse } from "next/server";
import { enviarPush, supabaseAdmin } from "@/lib/servidor";

export const dynamic = "force-dynamic";

/** Botão "Testar notificação" do app: manda um push para o próprio usuário */
export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return NextResponse.json({ erro: "sem login" }, { status: 401 });
  const { data, error } = await supabaseAdmin().auth.getUser(token);
  if (error || !data.user) return NextResponse.json({ erro: "login inválido" }, { status: 401 });

  const r = await enviarPush([data.user.id], {
    title: "✅ Notificações funcionando",
    body: "Você vai ser avisado aqui quando um trabalho sair da sua agenda.",
    url: "/",
    tag: "teste",
  });
  return NextResponse.json(r);
}
