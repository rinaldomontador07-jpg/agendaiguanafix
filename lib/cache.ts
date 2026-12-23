"use client";

const PREFIXO = "cache:";
const VALIDADE_MS = 12 * 3600_000; // depois de 12 h o cache é ignorado

/** Lê a última versão guardada neste celular (ou null se não houver / estiver velha) */
export function lerCache<T>(chave: string): T | null {
  try {
    const bruto = localStorage.getItem(PREFIXO + chave);
    if (!bruto) return null;
    const { t, v } = JSON.parse(bruto) as { t: number; v: T };
    return Date.now() - t < VALIDADE_MS ? v : null;
  } catch {
    return null;
  }
}

export function gravarCache(chave: string, valor: unknown) {
  try {
    localStorage.setItem(PREFIXO + chave, JSON.stringify({ t: Date.now(), v: valor }));
  } catch {
    // sem espaço ou modo privado: segue sem cache
  }
}

/** Apaga tudo (usado ao sair da conta) */
export function limparCache() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIXO))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignora
  }
}
