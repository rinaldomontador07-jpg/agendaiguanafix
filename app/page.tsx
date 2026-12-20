"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import ComLogin, { type Perfil } from "@/components/ComLogin";
import Notificacoes from "@/components/Notificacoes";
import { supabase } from "@/lib/supabase";
import { useDados } from "@/lib/useDados";
import { agruparPorEndereco, corDificuldade, dataCurta, diaSemana, ehManha, hojeSP, reais, somarDias, type Visita } from "@/lib/formato";

const DIAS_MINIMOS = 14;

export default function Inicio() {
  return <ComLogin>{(perfil) => <Agenda perfil={perfil} />}</ComLogin>;
}

type Evento = { id: number; tipo: string; descricao: string; criado_em: string };

function Agenda({ perfil }: { perfil: Perfil }) {
  const router = useRouter();
  const hoje = hojeSP();

  const { dados, erro } = useDados(async () => {
    const db = supabase();
    const [v, e] = await Promise.all([
      db.from("visitas").select("*").eq("status", "ativo").gte("data", hoje).order("data").order("hora_inicio"),
      db
        .from("eventos")
        .select("id, tipo, descricao, criado_em")
        .eq("tipo", "removido")
        .gte("criado_em", new Date(Date.now() - 3 * 86400_000).toISOString())
        .order("criado_em", { ascending: false }),
    ]);
    if (v.error) throw v.error;
    if (e.error) throw e.error;
    return { visitas: v.data as Visita[], removidos: e.data as Evento[] };
  }, [hoje]);

  // Agrupa por dia; mostra pelo menos 14 dias seguidos (inclusive os vazios)
  const porDia = new Map<string, Visita[]>();
  for (const v of dados?.visitas ?? []) porDia.set(v.data, [...(porDia.get(v.data) ?? []), v]);
  // Próximos 14 dias sempre aparecem (mesmo livres); depois disso, só os dias que têm trabalho
  const dias: string[] = [];
  for (let i = 0; i < DIAS_MINIMOS; i++) dias.push(somarDias(hoje, i));
  const limite = dias[dias.length - 1];
  for (const d of [...porDia.keys()].sort()) if (d > limite) dias.push(d);

  const sair = async () => {
    await supabase().auth.signOut();
    router.replace("/login");
  };

  return (
    <>
      <header className="topo">
        <h1>
          Minha agenda
          <span className="sub">{perfil.nome}</span>
        </h1>
        <button className="acao" onClick={sair}>Sair</button>
      </header>
      <main>
        <Notificacoes />

        {!!dados?.removidos.length && (
          <div className="aviso">
            <strong>⚠️ Saíram da sua agenda (últimos 3 dias)</strong>
            <ul>
              {dados.removidos.map((r) => (
                <li key={r.id}>{r.descricao}</li>
              ))}
            </ul>
          </div>
        )}

        {erro && <div className="erro">Erro ao carregar: {erro}</div>}
        {!dados && !erro && <div className="vazio-msg">Carregando…</div>}

        {dados &&
          dias.map((d) => {
            const lista = porDia.get(d) ?? [];
            const manha = lista.filter(ehManha);
            const tarde = lista.filter((v) => !ehManha(v));
            const soma = (l: Visita[]) => l.reduce((s, v) => s + (v.valor_centavos ?? 0), 0);
            return (
              <Link
                key={d}
                href={`/dia/${d}`}
                className={`cartao dia${lista.length ? "" : " vazio"}${d === hoje ? " hoje" : ""}`}
              >
                <div className="dia-cab">
                  <strong>
                    {d === hoje ? "Hoje" : diaSemana(d, true)} · {dataCurta(d)}
                  </strong>
                  {lista.length > 0 && <span className="total">{reais(soma(lista))}</span>}
                </div>
                <div className="periodos">
                  <Periodo rotulo="Manhã" lista={manha} total={soma(manha)} />
                  <Periodo rotulo="Tarde" lista={tarde} total={soma(tarde)} />
                </div>
              </Link>
            );
          })}
      </main>
    </>
  );
}

function Periodo({ rotulo, lista, total }: { rotulo: string; lista: Visita[]; total: number }) {
  const grupos = agruparPorEndereco(lista);
  const paradas = grupos.length < lista.length ? ` · ${grupos.length} parada${grupos.length === 1 ? "" : "s"}` : "";
  return (
    <div className="periodo">
      <div className="rot">{rotulo}</div>
      <div className="qtd">{lista.length === 0 ? "Livre" : `${lista.length} trabalho${lista.length > 1 ? "s" : ""}`}</div>
      {lista.length > 0 && (
        <div className="val">
          {reais(total)}
          {paradas}
        </div>
      )}
      <div className="bolinhas">
        {grupos.map((g) => (
          <span key={g[0].job_id} className={g.length > 1 ? "grupo" : "solo"}>
            {g.map((v) => (
              <span key={v.job_id} className="bolinha" style={{ background: corDificuldade(v.dificuldade) }} />
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}
