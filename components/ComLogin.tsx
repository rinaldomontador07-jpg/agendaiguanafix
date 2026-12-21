"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export type Acesso = { conta: string; rotulo: string };

export type Perfil = {
  user_id: string;
  nome: string;
  /** conta da própria pessoa */
  conta: string;
  /** agendas que a pessoa pode abrir (a própria primeiro) */
  contas: Acesso[];
  /** agenda que está na tela agora */
  contaAtiva: string;
  trocarConta: (conta: string) => void;
};

type Base = Pick<Perfil, "user_id" | "nome" | "conta" | "contas">;

const CHAVE = "conta-ativa";

/** Só mostra o conteúdo se a pessoa estiver logada e tiver perfil cadastrado */
export default function ComLogin({ children }: { children: (perfil: Perfil) => React.ReactNode }) {
  const router = useRouter();
  const [base, setBase] = useState<Base | null>(null);
  const [ativa, setAtiva] = useState<string | null>(null);
  const [semPerfil, setSemPerfil] = useState(false);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data } = await supabase().auth.getSession();
      if (!data.session) {
        router.replace("/login");
        return;
      }
      const uid = data.session.user.id;
      const { data: p } = await supabase().from("perfis").select("user_id, nome, conta").eq("user_id", uid).maybeSingle();
      if (!ativo) return;
      if (!p) return setSemPerfil(true);

      // Agendas permitidas (se a tabela ainda não existir, só a própria)
      const { data: ac } = await supabase().from("acessos").select("conta, rotulo").eq("user_id", uid);
      const outras = ((ac ?? []) as Acesso[]).filter((a) => a.conta !== p.conta);
      const contas: Acesso[] = [{ conta: p.conta, rotulo: "Minha agenda" }, ...outras];

      // Conta pedida pelo link (ex.: toque numa notificação) ou lembrada da última vez
      const pedida = new URLSearchParams(window.location.search).get("conta") ?? localStorage.getItem(CHAVE);
      const escolhida = contas.some((c) => c.conta === pedida) ? (pedida as string) : p.conta;

      if (!ativo) return;
      setBase({ ...p, contas });
      setAtiva(escolhida);
    })();
    return () => {
      ativo = false;
    };
  }, [router]);

  // Cabeçalho muda de cor quando você está vendo a agenda de outra pessoa
  useEffect(() => {
    if (base && ativa) document.documentElement.dataset.outra = ativa !== base.conta ? "1" : "";
    return () => {
      delete document.documentElement.dataset.outra;
    };
  }, [base, ativa]);

  const trocarConta = useCallback((conta: string) => {
    localStorage.setItem(CHAVE, conta);
    setAtiva(conta);
  }, []);

  if (semPerfil) {
    return (
      <div className="login">
        <h1>Quase lá</h1>
        <p>Seu login funcionou, mas ainda não está ligado a uma conta. Peça para cadastrar seu perfil no Supabase.</p>
        <button className="botao sec" onClick={() => supabase().auth.signOut().then(() => router.replace("/login"))}>
          Sair
        </button>
      </div>
    );
  }
  if (!base || !ativa) return <div className="vazio-msg">Carregando…</div>;
  return <>{children({ ...base, contaAtiva: ativa, trocarConta })}</>;
}
