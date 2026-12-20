"use client";

import { useCallback, useEffect, useState } from "react";

/** Carrega dados e recarrega sozinho ao voltar para o app e a cada minuto */
export function useDados<T>(carregar: () => Promise<T>, deps: unknown[]) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState("");

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recarregar = useCallback(async () => {
    try {
      setDados(await carregar());
      setErro("");
    } catch (e) {
      setErro((e as Error).message);
    }
  }, deps);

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
