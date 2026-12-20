"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password: senha });
    setCarregando(false);
    if (error) setErro("E-mail ou senha incorretos.");
    else router.replace("/");
  }

  return (
    <form className="login" onSubmit={entrar}>
      <h1>Agenda de Montagem</h1>
      <input className="campo" type="email" placeholder="E-mail" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input className="campo" type="password" placeholder="Senha" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
      {erro && <div className="erro">{erro}</div>}
      <button className="botao" disabled={carregando}>{carregando ? "Entrando…" : "Entrar"}</button>
    </form>
  );
}
