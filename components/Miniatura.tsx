"use client";

import { useEffect, useState } from "react";

/** Miniatura da primeira foto do móvel; ao tocar abre todas as fotos em tela cheia */
export default function Miniatura({ v }: { v: { foto_url: string | null; fotos: string[] | null } }) {
  const [aberta, setAberta] = useState(false);
  const lista = v.fotos?.length ? v.fotos : v.foto_url ? [v.foto_url] : [];

  // Fecha com a tecla Esc e trava a rolagem da página por baixo
  useEffect(() => {
    if (!aberta) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberta(false);
    document.addEventListener("keydown", esc);
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = anterior;
    };
  }, [aberta]);

  if (lista.length === 0) return null;

  return (
    <>
      <button className="mini" onClick={() => setAberta(true)} aria-label={`Ver ${lista.length} foto(s) do móvel`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={lista[0]} alt="Foto do móvel" loading="lazy" referrerPolicy="no-referrer" />
        {lista.length > 1 && <span className="mini-qtd">+{lista.length - 1}</span>}
      </button>

      {aberta && (
        <div className="galeria" onClick={() => setAberta(false)}>
          <button className="galeria-x" aria-label="Fechar" onClick={() => setAberta(false)}>
            ✕
          </button>
          <div className="galeria-faixa" onClick={(e) => e.stopPropagation()}>
            {lista.map((url, i) => (
              <div key={url} className="galeria-item" onClick={() => setAberta(false)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`Foto ${i + 1} de ${lista.length}`} loading={i < 2 ? "eager" : "lazy"} referrerPolicy="no-referrer" />
                <span className="galeria-num">
                  {i + 1} / {lista.length}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
