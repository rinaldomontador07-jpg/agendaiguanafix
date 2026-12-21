"use client";

import type { Perfil } from "@/components/ComLogin";

/** Botões para alternar entre a própria agenda e a do outro (só aparece se houver mais de uma) */
export default function TrocaAgenda({ perfil }: { perfil: Perfil }) {
  if (perfil.contas.length < 2) return null;
  return (
    <div className="troca" role="tablist">
      {perfil.contas.map((c) => (
        <button
          key={c.conta}
          role="tab"
          aria-selected={c.conta === perfil.contaAtiva}
          className={c.conta === perfil.contaAtiva ? "sel" : ""}
          onClick={() => perfil.trocarConta(c.conta)}
        >
          {c.rotulo}
        </button>
      ))}
    </div>
  );
}
