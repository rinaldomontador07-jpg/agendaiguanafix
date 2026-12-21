"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Carrega dados e recarrega sozinho ao voltar para o app e a cada minuto */
export function useDados<T>(carregar: () => Promise<T>, deps: unknown[]) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState("");
  const pedido = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recarregar = useCallback(async () => {
    const meu = ++pedido.current;
    try {
      const r = await carregar();
      if (meu !== pedido.current) return; // chegou depois de uma troca de agenda: descarta
      setDados(r);
      setErro("");
    } catch (e) {
      if (meu === pedido.current) setErro((e as Error).message);
    }
  }, deps);

  // Ao mudar de agenda/dia, esvazia para não mostrar dados da outra agenda
  const chave = JSON.stringify(deps);
  useEffect(() => {
    setDados(null);
  }, [chave]);

  useEffect(() => {
    recarregar();
    const aoVoltar = () => document.visibilityState === "visible" && recarregar();
    document.addEventListener("visibilitychange", aoVoltar);
    const t = setInterval(recarregar, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", aoVoltar);
      clearInterval(t);
    };
  }, [recarregar]);

  return { dados, erro, recarregar, setDados };
}
