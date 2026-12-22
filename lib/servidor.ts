import "server-only";
import { createClient } from "@supabase/supabase-js";
import * as webpush from "web-push";

/** Cliente do Supabase com poder total (só roda no servidor) */
export function supabaseAdmin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

let vapidOk = false;
function configurarVapid() {
  if (vapidOk) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:agenda@example.com",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  vapidOk = true;
}

export type Aviso = {
  title: string;
  body: string;
  url?: string;
  /** Mesma tag = a notificação nova substitui a anterior no celular */
  tag?: string;
  /** Sem som nem vibração (usado nas substituições) */
  silenciosa?: boolean;
  /** Fecha a notificação sozinha depois de tantos milissegundos (onde o celular permitir) */
  fecharEm?: number;
};

/** Manda notificação push para todos os celulares inscritos dos usuários informados */
export async function enviarPush(userIds: string[], aviso: Aviso) {
  if (userIds.length === 0) return { enviados: 0 };
  configurarVapid();
  const db = supabaseAdmin();
  const { data: inscricoes, error } = await db
    .from("push_inscricoes")
    .select("endpoint, p256dh, auth")
    .in("user_id", userIds);
  if (error) throw error;

  let enviados = 0;
  await Promise.all(
    (inscricoes ?? []).map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(aviso),
          { TTL: 60 * 60 * 24, urgency: "high" },
        );
        enviados++;
      } catch (e: unknown) {
        const status = (e as { statusCode?: number }).statusCode;
        // Inscrição vencida (app desinstalado / permissão retirada): apaga
        if (status === 404 || status === 410) {
          await db.from("push_inscricoes").delete().eq("endpoint", s.endpoint);
        } else {
          console.error("Falha ao enviar push", status, e);
        }
      }
    }),
  );
  return { enviados };
}

/** Quem recebe o aviso de uma conta: o dono (vê "sua agenda") e quem tem acesso à agenda dele */
export async function destinatariosDaConta(conta: string) {
  const db = supabaseAdmin();
  const [donos, acessos] = await Promise.all([
    db.from("perfis").select("user_id, nome").eq("conta", conta),
    db.from("acessos").select("user_id").eq("conta", conta),
  ]);
  if (donos.error) throw donos.error;
  const idsDonos = (donos.data ?? []).map((d) => d.user_id as string);
  const outros = (acessos.data ?? []).map((a) => a.user_id as string).filter((id) => !idsDonos.includes(id));
  return { donos: idsDonos, outros, nomeDono: (donos.data?.[0]?.nome as string | undefined) ?? conta };
}
