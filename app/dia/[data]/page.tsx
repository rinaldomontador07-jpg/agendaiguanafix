"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import ComLogin, { type Perfil } from "@/components/ComLogin";
import Miniatura from "@/components/Miniatura";
import TrocaAgenda from "@/components/TrocaAgenda";
import { supabase } from "@/lib/supabase";
import { useDados } from "@/lib/useDados";
import {
  DIFICULDADES,
  LIMITE_POR_DIA,
  agruparPorEndereco,
  primeiroNome,
  corDificuldade,
  dataCurta,
  diaSemana,
  ehManha,
  horario,
  reais,
  type Dificuldade,
  type Visita,
} from "@/lib/formato";

type VisitaDia = Visita & { status: string };

export default function PaginaDia() {
  const { data } = useParams<{ data: string }>();
  return <ComLogin>{(perfil) => <Dia data={data} perfil={perfil} />}</ComLogin>;
}

function Dia({ data, perfil }: { data: string; perfil: Perfil }) {
  const { dados, erro, atualizando, setDados } = useDados(async () => {
    const db = supabase();
    const { data: v, error } = await db
      .from("visitas")
      .select("*")
      .eq("conta", perfil.contaAtiva)
      .eq("data", data)
      .in("status", ["ativo", "removido"])
      .order("hora_inicio");
    if (error) throw error;
    const lista = v as VisitaDia[];
    // Removidos só aparecem enquanto o aviso não foi apagado
    const idsRemovidos = lista.filter((x) => x.status === "removido").map((x) => x.job_id);
    if (idsRemovidos.length === 0) return lista;
    const { data: ev, error: e2 } = await db
      .from("eventos")
      .select("id, job_id, visto_em")
      .eq("tipo", "removido")
      .is("excluido_em", null)
      .in("job_id", idsRemovidos);
    if (e2) throw e2;
    const vivos = new Set((ev ?? []).map((x) => x.job_id as number));
    return lista.filter((x) => x.status !== "removido" || vivos.has(x.job_id));
  }, [data, perfil.contaAtiva], `dia:${perfil.user_id}:${perfil.contaAtiva}:${data}`);

  async function mudarDificuldade(v: VisitaDia, d: Dificuldade) {
    const nova = v.dificuldade === d ? null : d; // tocar de novo desmarca
    setDados((lista) => lista?.map((x) => (x.job_id === v.job_id ? { ...x, dificuldade: nova } : x)) ?? null);
    const { error } = await supabase().from("visitas").update({ dificuldade: nova }).eq("job_id", v.job_id);
    if (error) {
      alert("Não salvou: " + error.message);
      setDados((lista) => lista?.map((x) => (x.job_id === v.job_id ? { ...x, dificuldade: v.dificuldade } : x)) ?? null);
    }
  }

  async function apagarRemovido(v: VisitaDia) {
    setDados((lista) => lista?.filter((x) => x.job_id !== v.job_id) ?? null);
    const { error } = await supabase()
      .from("eventos")
      .update({ excluido_em: new Date().toISOString() })
      .eq("tipo", "removido")
      .eq("job_id", v.job_id)
      .is("excluido_em", null);
    if (error) {
      alert("Não consegui apagar: " + error.message);
      setDados((lista) => (lista ? [...lista, v] : [v]));
    }
  }

  const ativos = (dados ?? []).filter((v) => v.status === "ativo");
  const removidos = (dados ?? []).filter((v) => v.status === "removido");
  const total = ativos.reduce((s, v) => s + (v.valor_centavos ?? 0), 0);
  const porColaborador = new Map<string, number>();
  for (const v of ativos) {
    const n = primeiroNome(v.employee_nome);
    porColaborador.set(n, (porColaborador.get(n) ?? 0) + 1);
  }

  const secao = (titulo: string, lista: VisitaDia[]) => {
    const grupos = agruparPorEndereco(lista);
    return (
      <>
        <div className="secao">
          <span>
            {titulo}
            {lista.length > 0 && ` · ${grupos.length} parada${grupos.length === 1 ? "" : "s"}`}
          </span>
          <span>{lista.length ? reais(lista.reduce((s, v) => s + (v.valor_centavos ?? 0), 0)) : "livre"}</span>
        </div>
        {grupos.map((g) => {
          const cartoes = g.map((v) => (
            <Trabalho key={v.job_id} v={v} onDificuldade={(d) => mudarDificuldade(v, d)} />
          ));
          if (g.length === 1) return cartoes;
          return (
            <div key={g[0].job_id} className="mesmo-end">
              <div className="mesmo-end-cab">
                <span>📍 {g[0].endereco?.split(",").slice(0, 2).join(",")}</span>
                <span>
                  {g.length} serviços · {reais(g.reduce((s, v) => s + (v.valor_centavos ?? 0), 0))}
                </span>
              </div>
              {cartoes}
            </div>
          );
        })}
      </>
    );
  };

  return (
    <>
      <header className="topo">
        <Link href="/" className="voltar" aria-label="Voltar">‹</Link>
        <h1>
          {diaSemana(data, true)} · {dataCurta(data)}
          <span className="sub">
            {ativos.length} trabalho{ativos.length === 1 ? "" : "s"} · {reais(total)}
          </span>
        </h1>
      </header>
      <main>
        <TrocaAgenda perfil={perfil} />
        {atualizando && dados && <div className="atualizando">Atualizando…</div>}
        {erro && <div className="erro">Erro ao carregar: {erro}</div>}
        {!dados && !erro && <div className="vazio-msg">Carregando…</div>}
        {porColaborador.size > 0 && (
          <div className="colabs">
            {[...porColaborador].map(([nome, qtd]) => (
              <span key={nome} className={`colab${qtd >= LIMITE_POR_DIA ? " cheio" : ""}`}>
                {nome} {qtd}/{LIMITE_POR_DIA}
              </span>
            ))}
          </div>
        )}
        {dados && (
          <>
            {secao("Manhã", ativos.filter(ehManha))}
            {secao("Tarde", ativos.filter((v) => !ehManha(v)))}
            {removidos.length > 0 && (
              <>
                <div className="secao"><span>Saíram da agenda</span></div>
                {removidos.map((v) => (
                  <Trabalho key={v.job_id} v={v} onApagar={() => apagarRemovido(v)} />
                ))}
              </>
            )}
          </>
        )}
      </main>
    </>
  );
}

function Trabalho({
  v,
  onDificuldade,
  onApagar,
}: {
  v: VisitaDia;
  onDificuldade?: (d: Dificuldade) => void;
  onApagar?: () => void;
}) {
  const mapa = v.lat && v.lng ? `https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lng}` : null;
  return (
    <div className={`cartao trab${v.status === "removido" ? " removido" : ""}`} style={{ borderLeftColor: corDificuldade(v.dificuldade) }}>
      {onApagar && (
        <button className="aviso-x apagar-cartao" aria-label="Apagar aviso" onClick={onApagar}>
          ✕
        </button>
      )}
      <Miniatura v={v} />
      <h3>{v.movel ?? "Trabalho"}</h3>
      <div className="linha">
        <span>
          📍 <span className="bairro">{v.bairro}</span>
        </span>
        <span className="valor">{reais(v.valor_centavos)}</span>
      </div>
      <div className="det">
        🕐 {horario(v)} · 👤 {primeiroNome(v.employee_nome)} · {v.codigo}
        {mapa && (
          <>
            {" · "}
            <a href={mapa} target="_blank" rel="noreferrer">mapa</a>
          </>
        )}
      </div>
      {v.data_anterior && v.data_anterior !== v.data && (
        <div className="reag">Reagendado (antes {dataCurta(v.data_anterior)})</div>
      )}
      {onDificuldade && (
        <div className="difs">
          {DIFICULDADES.map((d) => {
            const sel = v.dificuldade === d.valor;
            return (
              <button
                key={d.valor}
                className={`dif${sel ? " sel" : ""}`}
                style={sel ? { background: d.cor, borderColor: d.cor } : { borderColor: d.cor + "66" }}
                onClick={() => onDificuldade(d.valor)}
              >
                {d.rotulo}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
