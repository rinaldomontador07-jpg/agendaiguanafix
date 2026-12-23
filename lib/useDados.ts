"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { gravarCache, lerCache } from "@/lib/cache";

/**
 * Carrega dados e recarrega sozinho ao voltar para o app e a cada minuto.
 * Com `chaveCache`, mostra na hora a última versão guardada no celular e atualiza por trás
 * (`atualizando` fica verdadeiro até a primeira resposta nova chegar).
 */
export function useDados<T>(carregar: () => Promise<T>, deps: unknown[], chaveCache?: string) {
  const [dados, setDados] = useState<T | null>(() => (chaveCache ? lerCache<T>(chaveCache) : null));
  const [erro, setErro] = useState("");
  const [atualizando, setAtualizando] = useState(true);
  const pedido = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recarregar = useCallback(async () => {
    const meu = ++pedido.current;
    try {
      const r = await carregar();
      if (meu !== pedido.current) return; // chegou depois de uma troca de agenda: descarta
      setDados(r);
      setErro("");
      setAtualizando(false);
      if (chaveCache) gravarCache(chaveCache, r);
    } catch (e) {
      if (meu === pedido.current) {
        setErro((e as Error).message);
        setAtualizando(false);
      }
    }
  }, [...deps, chaveCache]);

  // Ao mudar de agenda/dia, troca para o cache daquela agenda (ou esvazia) para não mostrar dados da outra
  const chave = JSON.stringify([deps, chaveCache]);
  useEffect(() => {
    setDados(chaveCache ? lerCache<T>(chaveCache) : null);
    setAtualizando(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  return { dados, erro, atualizando, recarregar, setDados };
}
