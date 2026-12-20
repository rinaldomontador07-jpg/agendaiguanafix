"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Estado = "carregando" | "instalar-ios" | "sem-suporte" | "negado" | "desligado" | "ligado";

function chaveParaBytes(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function salvarInscricao(sub: PushSubscription) {
  const j = sub.toJSON();
  const { error } = await supabase()
    .from("push_inscricoes")
    .upsert({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth }, { onConflict: "endpoint" });
  if (error) throw error;
}

/** Cartão para ligar as notificações neste celular */
export default function Notificacoes() {
  const [estado, setEstado] = useState<Estado>("carregando");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const instalado =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setEstado(ios && !instalado ? "instalar-ios" : "sem-suporte");
        return;
      }
      if (Notification.permission === "denied") return setEstado("negado");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        await salvarInscricao(sub).catch(() => {});
        setEstado("ligado");
      } else setEstado("desligado");
    })();
  }, []);

  async function ativar() {
    setMsg("");
    try {
      // No iPhone o pedido de permissão precisa ser a primeira coisa após o toque
      const permissao = await Notification.requestPermission();
      if (permissao !== "granted") return setEstado(permissao === "denied" ? "negado" : "desligado");
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: chaveParaBytes(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!),
        }));
      await salvarInscricao(sub);
      setEstado("ligado");
    } catch (e) {
      setMsg("Não consegui ativar: " + (e as Error).message);
    }
  }

  async function testar() {
    setMsg("Enviando…");
    const { data } = await supabase().auth.getSession();
    const r = await fetch("/api/push/teste", {
      method: "POST",
      headers: { authorization: `Bearer ${data.session?.access_token}` },
    });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? (j.enviados ? "Enviado! Deve chegar em segundos." : "Nenhum celular inscrito.") : "Erro: " + (j.erro ?? r.status));
  }

  if (estado === "carregando") return null;
  if (estado === "ligado") {
    return (
      <div className="rodape">
        🔔 Notificações ligadas neste celular · <button onClick={testar}>testar</button>
        {msg && <div>{msg}</div>}
      </div>
    );
  }
  return (
    <div className="aviso info">
      {estado === "instalar-ios" && (
        <>
          <strong>Instale o app para receber avisos</strong>
          No Safari, toque em <b>Compartilhar</b> (quadrado com seta) → <b>Adicionar à Tela de Início</b>. Depois abra
          pelo ícone e ligue as notificações.
        </>
      )}
      {estado === "sem-suporte" && <>Este navegador não aceita notificações. Use o Chrome (Android) ou instale o app (iPhone).</>}
      {estado === "negado" && <>As notificações foram bloqueadas. Libere nas configurações do celular para este app.</>}
      {estado === "desligado" && (
        <>
          <strong>Receber aviso quando um trabalho sair da agenda?</strong>
          <button className="botao" style={{ marginTop: 8 }} onClick={ativar}>
            🔔 Ligar notificações
          </button>
        </>
      )}
      {msg && <div className="erro">{msg}</div>}
    </div>
  );
}
