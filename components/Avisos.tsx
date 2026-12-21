"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

export type Aviso = { id: number; job_id: number; descricao: string; criado_em: string; visto_em: string | null };

/** Há quanto tempo: "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias" */
function quando(iso: string) {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "ontem" : `há ${d} dias`;
}

/**
 * Avisos de trabalhos que saíram da agenda.
 * - Os ainda não vistos ficam em cima, em vermelho.
 * - Depois de alguns segundos na tela eles são marcados como vistos e, na próxima vez, vão para "Já vistos".
 * - Cada aviso tem um ✕ para apagar.
 */
export default function Avisos({
  avisos,
  aoMudar,
  marcarVisto = true,
}: {
  avisos: Aviso[];
  /** Chamado depois de marcar como visto ou apagar, para recarregar a lista */
  aoMudar: () => void;
  /** Falso ao olhar a agenda de outra pessoa: não marca os avisos dela como vistos */
  marcarVisto?: boolean;
}) {
  // Os que eram novos quando a tela abriu continuam "novos" até sair da tela (não pulam de lugar na sua frente)
  const novosNaSessao = useRef(new Set<number>());
  const [apagados, setApagados] = useState<Set<number>>(new Set());
  const [abertoVistos, setAbertoVistos] = useState(false);

  for (const a of avisos) if (!a.visto_em) novosNaSessao.current.add(a.id);

  const visiveis = avisos.filter((a) => !apagados.has(a.id));
  const novos = visiveis.filter((a) => novosNaSessao.current.has(a.id));
  const vistos = visiveis.filter((a) => !novosNaSessao.current.has(a.id));

  // Marca como visto depois de 4 segundos com a tela aberta
  const idsParaMarcar = avisos.filter((a) => !a.visto_em).map((a) => a.id).join(",");
  useEffect(() => {
    if (!marcarVisto || !idsParaMarcar) return;
    const t = setTimeout(async () => {
      if (document.visibilityState !== "visible") return;
      await supabase()
        .from("eventos")
        .update({ visto_em: new Date().toISOString() })
        .in("id", idsParaMarcar.split(",").map(Number));
    }, 4000);
    return () => clearTimeout(t);
  }, [idsParaMarcar, marcarVisto]);

  async function apagar(ids: number[]) {
    setApagados((s) => new Set([...s, ...ids]));
    const { error } = await supabase().from("eventos").update({ excluido_em: new Date().toISOString() }).in("id", ids);
    if (error) {
      alert("Não consegui apagar: " + error.message);
      setApagados((s) => new Set([...s].filter((x) => !ids.includes(x))));
    } else aoMudar();
  }

  if (visiveis.length === 0) return null;

  const item = (a: Aviso) => (
    <li key={a.id}>
      <span className="aviso-texto">
        {a.descricao}
        <span className="aviso-quando"> · {quando(a.criado_em)}</span>
      </span>
      <button className="aviso-x" aria-label="Apagar aviso" onClick={() => apagar([a.id])}>
        ✕
      </button>
    </li>
  );

  return (
    <>
      {novos.length > 0 && (
        <div className="aviso">
          <div className="aviso-cab">
            <strong>
              ⚠️ {novos.length === 1 ? "1 trabalho saiu" : `${novos.length} trabalhos saíram`} da sua agenda
            </strong>
            <button className="aviso-limpar" onClick={() => apagar(novos.map((a) => a.id))}>
              Apagar {novos.length > 1 ? "todos" : ""}
            </button>
          </div>
          <ul>{novos.map(item)}</ul>
        </div>
      )}

      {vistos.length > 0 && (
        <div className="aviso visto">
          <div className="aviso-cab">
            <button className="aviso-abrir" onClick={() => setAbertoVistos((x) => !x)} aria-expanded={abertoVistos}>
              {abertoVistos ? "▾" : "▸"} Já vistos ({vistos.length})
            </button>
            {abertoVistos && (
              <button className="aviso-limpar" onClick={() => apagar(vistos.map((a) => a.id))}>
                Apagar {vistos.length > 1 ? "todos" : ""}
              </button>
            )}
          </div>
          {abertoVistos && <ul>{vistos.map(item)}</ul>}
        </div>
      )}
    </>
  );
}
