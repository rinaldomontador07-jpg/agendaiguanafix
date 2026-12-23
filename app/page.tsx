"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import ComLogin, { type Perfil } from "@/components/ComLogin";
import Avisos, { type Aviso } from "@/components/Avisos";
import Notificacoes from "@/components/Notificacoes";
import TrocaAgenda from "@/components/TrocaAgenda";
import { supabase } from "@/lib/supabase";
import { limparCache } from "@/lib/cache";
import { useDados } from "@/lib/useDados";
import { agruparPorEndereco, corDificuldade, dataCurta, diaSemana, ehManha, hojeSP, reais, somarDias, type Visita } from "@/lib/formato";

const DIAS_MINIMOS = 14;

export default function Inicio() {
  return <ComLogin>{(perfil) => <Agenda perfil={perfil} />}</ComLogin>;
}

function Agenda({ perfil }: { perfil: Perfil }) {
  const router = useRouter();
  const hoje = hojeSP();
  const conta = perfil.contaAtiva;
  const minha = conta === perfil.conta;
  const rotulo = perfil.contas.find((c) => c.conta === conta)?.rotulo ?? "Minha agenda";

  const { dados, erro, atualizando, recarregar } = useDados(async () => {
    const db = supabase();
    const [v, e] = await Promise.all([
      db
        .from("visitas")
        .select("job_id, data, periodo, hora_inicio, hora_fim, valor_centavos, dificuldade, endereco")
        .eq("conta", conta)
        .eq("status", "ativo").gte("data", hoje).order("data").order("hora_inicio"),
      db
        .from("eventos")
        .select("id, job_id, descricao, criado_em, visto_em")
        .eq("conta", conta)
        .eq("tipo", "removido")
        .is("excluido_em", null)
        .gte("criado_em", new Date(Date.now() - 14 * 86400_000).toISOString())
        .order("criado_em", { ascending: false }),
    ]);
    if (v.error) throw v.error;
    if (e.error) throw e.error;
    return { visitas: v.data as Visita[], removidos: e.data as Aviso[] };
  }, [hoje, conta], `home:${perfil.user_id}:${conta}`);

  // Agrupa por dia; mostra pelo menos 14 dias seguidos (inclusive os vazios)
  const porDia = new Map<string, Visita[]>();
  for (const v of dados?.visitas ?? []) porDia.set(v.data, [...(porDia.get(v.data) ?? []), v]);
  // Próximos 14 dias sempre aparecem (mesmo livres); depois disso, só os dias que têm trabalho
  const dias: string[] = [];
  for (let i = 0; i < DIAS_MINIMOS; i++) dias.push(somarDias(hoje, i));
  const limite = dias[dias.length - 1];
  for (const d of [...porDia.keys()].sort()) if (d > limite) dias.push(d);

  const sair = async () => {
    limparCache();
    await supabase().auth.signOut();
    router.replace("/login");
  };

  return (
    <>
      <header className="topo">
        <h1>
          {rotulo}
          <span className="sub">{minha ? perfil.nome : `vendo como ${perfil.nome}`}</span>
        </h1>
        <button className="acao" onClick={sair}>Sair</button>
      </header>
      <main>
        <TrocaAgenda perfil={perfil} />

        <Link href="/retirados" className="cartao link-lista">
          <span>🗂 Todos os serviços retirados</span>
          <span>›</span>
        </Link>

        <Notificacoes />

        {dados && <Avisos avisos={dados.removidos} aoMudar={recarregar} marcarVisto={minha} />}

        {atualizando && dados && <div className="atualizando">Atualizando…</div>}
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
