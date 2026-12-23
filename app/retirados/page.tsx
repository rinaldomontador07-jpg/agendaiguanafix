"use client";

import Link from "next/link";
import ComLogin, { type Perfil } from "@/components/ComLogin";
import Miniatura from "@/components/Miniatura";
import TrocaAgenda from "@/components/TrocaAgenda";
import { supabase } from "@/lib/supabase";
import { useDados } from "@/lib/useDados";
import {
  corDificuldade,
  dataCurta,
  diaSemana,
  ehManha,
  horario,
  primeiroNome,
  reais,
  rotuloDificuldade,
  type Visita,
} from "@/lib/formato";

type Retirado = Visita & {
  visit_id: number;
  titulo: string | null;
  descricao: string | null;
  complemento: string | null;
  cliente_nome: string | null;
  removido_em: string | null;
};

const LIMITE = 50;

const dataHora = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso))
    : "—";

export default function PaginaRetirados() {
  return <ComLogin>{(perfil) => <Retirados perfil={perfil} />}</ComLogin>;
}

function Retirados({ perfil }: { perfil: Perfil }) {
  const { dados, erro, atualizando, setDados, recarregar } = useDados(async () => {
    const { data, error } = await supabase()
      .from("visitas")
      .select("*")
      .eq("conta", perfil.contaAtiva)
      .eq("status", "removido")
      .is("historico_excluido_em", null)
      .order("removido_em", { ascending: false })
      .limit(LIMITE);
    if (error) throw error;
    return data as Retirado[];
  }, [perfil.contaAtiva], `retirados:${perfil.user_id}:${perfil.contaAtiva}`);

  async function excluir(ids: number[], pergunta: string) {
    if (!confirm(pergunta)) return;
    const anterior = dados;
    setDados((l) => l?.filter((x) => !ids.includes(x.job_id)) ?? null);
    const { error } = await supabase()
      .from("visitas")
      .update({ historico_excluido_em: new Date().toISOString() })
      .in("job_id", ids);
    if (error) {
      alert("Não consegui excluir: " + error.message);
      setDados(anterior);
    } else recarregar();
  }

  return (
    <>
      <header className="topo">
        <Link href="/" className="voltar" aria-label="Voltar">‹</Link>
        <h1>
          Serviços retirados
          <span className="sub">os {LIMITE} mais recentes</span>
        </h1>
      </header>
      <main>
        <TrocaAgenda perfil={perfil} />
        {atualizando && dados && <div className="atualizando">Atualizando…</div>}
        {erro && <div className="erro">Erro ao carregar: {erro}</div>}
        {!dados && !erro && <div className="vazio-msg">Carregando…</div>}
        {dados?.length === 0 && <div className="vazio-msg">Nenhum serviço retirado. 🎉</div>}

        {!!dados?.length && (
          <div className="secao">
            <span>{dados.length} serviço{dados.length === 1 ? "" : "s"}</span>
            <button
              className="limpar-tudo"
              onClick={() => excluir(dados.map((x) => x.job_id), `Excluir os ${dados.length} serviços desta lista?`)}
            >
              Excluir todos
            </button>
          </div>
        )}

        {dados?.map((v) => {
          const mapa = v.lat && v.lng ? `https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lng}` : null;
          return (
            <div key={v.job_id} className="cartao trab ret removido-info" style={{ borderLeftColor: corDificuldade(v.dificuldade) }}>
              <Miniatura v={v} />
              <h3>{v.movel ?? v.titulo ?? "Trabalho"}</h3>
              <div className="linha">
                <span>
                  {diaSemana(v.data)} {dataCurta(v.data)} · {ehManha(v) ? "manhã" : "tarde"} · {horario(v)}
                  {v.dificuldade && (
                    <span className="chip-dif" style={{ background: corDificuldade(v.dificuldade) }}>
                      {rotuloDificuldade(v.dificuldade)}
                    </span>
                  )}
                </span>
                <span className="valor">{reais(v.valor_centavos)}</span>
              </div>

              <div className="info">
                📍 <b>{v.bairro ?? "—"}</b>
                <br />
                {v.endereco ?? "—"}
                {v.complemento ? ` · ${v.complemento}` : ""}
                {mapa && (
                  <>
                    {" · "}
                    <a href={mapa} target="_blank" rel="noreferrer" style={{ color: "var(--marca)", textDecoration: "underline" }}>
                      mapa
                    </a>
                  </>
                )}
              </div>
              <div className="info">
                👤 <b>{v.cliente_nome ?? "—"}</b>
              </div>
              <div className="info">
                🧾 Código <b>{v.codigo ?? "—"}</b> · ID {v.job_id} · Visita {v.visit_id}
                <br />
                🔧 Registrado em: <b>{primeiroNome(v.employee_nome)}</b>
              </div>

              {v.descricao && <div className="desc">{v.descricao}</div>}
              <div className="saiu">Saiu da agenda em {dataHora(v.removido_em)}</div>

              <button
                className="excluir"
                onClick={() => excluir([v.job_id], "Excluir este serviço da lista?")}
              >
                Excluir
              </button>
            </div>
          );
        })}
      </main>
    </>
  );
}
