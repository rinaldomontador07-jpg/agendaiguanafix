"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export type Perfil = { user_id: string; nome: string; employee_id: number };

/** Só mostra o conteúdo se a pessoa estiver logada e tiver perfil cadastrado */
export default function ComLogin({ children }: { children: (perfil: Perfil) => React.ReactNode }) {
  const router = useRouter();
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [semPerfil, setSemPerfil] = useState(false);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data } = await supabase().auth.getSession();
      if (!data.session) {
        router.replace("/login");
        return;
      }
      const { data: p } = await supabase()
        .from("perfis")
        .select("user_id, nome, employee_id")
        .eq("user_id", data.session.user.id)
        .maybeSingle();
      if (!ativo) return;
      if (p) setPerfil(p);
      else setSemPerfil(true);
    })();
    return () => {
      ativo = false;
    };
  }, [router]);

  if (semPerfil) {
    return (
      <div className="login">
        <h1>Quase lá</h1>
        <p>Seu login funcionou, mas ainda não está ligado a um montador. Peça para cadastrar seu perfil no Supabase.</p>
        <button className="botao sec" onClick={() => supabase().auth.signOut().then(() => router.replace("/login"))}>
          Sair
        </button>
      </div>
    );
  }
  if (!perfil) return <div className="vazio-msg">Carregando…</div>;
  return <>{children(perfil)}</>;
}
