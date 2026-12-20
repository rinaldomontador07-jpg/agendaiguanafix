import { NextRequest, NextResponse } from "next/server";
import { paraLinha, type VisitaIguana } from "@/lib/iguana";
import { enviarPush, supabaseAdmin, usuariosPorEmployee } from "@/lib/servidor";
import { dataCurta, diaSemana, ehManha, hojeSP, reais } from "@/lib/formato";

export const dynamic = "force-dynamic";

type Linha = ReturnType<typeof paraLinha> & {
  status?: string;
  dificuldade?: string | null;
};

/**
 * Recebe do n8n a resposta da agenda da IguanaFix e sincroniza com o banco.
 *
 * Chamada: POST /api/sync?conta=rinaldo
 *   header  x-sync-secret: <SYNC_SECRET>
 *   corpo   a resposta crua da API ({ success, data: { visits: [...] } })
 *
 * Regras:
 *  - trabalho novo                      -> entra na agenda
 *  - mesmo jobId com outra data/período -> reagendado (sem notificação)
 *  - jobId passou para outro montador   -> removido da agenda do montador antigo (notifica)
 *  - jobId sumiu e a data era FUTURA    -> removido (notifica)
 *  - jobId sumiu e a data era hoje/passado -> concluído (sem notificação)
 */
export async function POST(req: NextRequest) {
  const segredo = process.env.SYNC_SECRET;
  if (!segredo || req.headers.get("x-sync-secret") !== segredo) {
    return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  }

  let corpo: { success?: boolean; conta?: string; data?: { visits?: unknown }; visits?: unknown };
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ erro: "JSON inválido" }, { status: 400 });
  }

  const conta = (req.nextUrl.searchParams.get("conta") || corpo.conta || "principal").trim();
  const visits = (corpo?.data?.visits ?? corpo?.visits) as VisitaIguana[] | undefined;
  if (corpo.success === false || !Array.isArray(visits)) {
    return NextResponse.json({ erro: "A resposta não tem data.visits — token vencido?" }, { status: 400 });
  }

  const db = supabaseAdmin();
  const hoje = hojeSP();
  const agora = new Date().toISOString();

  // Converte (ignorando visitas já finalizadas) e remove jobIds repetidos
  const porJob = new Map<number, Linha>();
  for (const v of visits) {
    if (v.finished || v.jobFinished) continue;
    if (!porJob.has(v.jobId)) porJob.set(v.jobId, paraLinha(v, conta));
  }
  const linhas = [...porJob.values()];
  const ids = linhas.map((l) => l.job_id);

  // O que já estava no banco
  const { data: ativos, error: e1 } = await db.from("visitas").select("*").eq("conta", conta).eq("status", "ativo");
  if (e1) return erro(e1);
  const antigos = new Map<number, Linha>((ativos ?? []).map((a) => [a.job_id, a]));
  if (ids.length) {
    const { data: conhecidos, error: e2 } = await db.from("visitas").select("*").in("job_id", ids);
    if (e2) return erro(e2);
    for (const c of conhecidos ?? []) antigos.set(c.job_id, c);
  }

  // Proteção: a API devolveu lista vazia mas havia vários trabalhos futuros -> provável falha, não mexe
  const futurosAtivos = (ativos ?? []).filter((a) => a.data > hoje);
  if (linhas.length === 0 && futurosAtivos.length >= 2) {
    return NextResponse.json({ ignorado: true, motivo: "lista vazia suspeita" });
  }

  const eventos: { employee_id: number; job_id: number; tipo: string; descricao: string }[] = [];
  const removidosPorEmployee = new Map<number, { descricao: string; data: string }[]>();
  const marcarRemovido = (a: Linha, motivo?: string) => {
    if (!a.employee_id) return;
    const descricao = descrever(a) + (motivo ? ` (${motivo})` : "");
    eventos.push({ employee_id: a.employee_id, job_id: a.job_id, tipo: "removido", descricao });
    const lista = removidosPorEmployee.get(a.employee_id) ?? [];
    lista.push({ descricao, data: a.data });
    removidosPorEmployee.set(a.employee_id, lista);
  };

  let reagendados = 0;
  const upserts = linhas.map((l) => {
    const a = antigos.get(l.job_id);
    const extra: Record<string, unknown> = { status: "ativo", removido_em: null, atualizado_em: agora };
    if (a && a.status === "ativo") {
      if (a.employee_id && a.employee_id !== l.employee_id) {
        marcarRemovido(a, "passou para outro montador");
      } else if (a.data !== l.data || a.periodo !== l.periodo) {
        reagendados++;
        extra.data_anterior = a.data;
        extra.reagendado_em = agora;
        if (l.employee_id) {
          eventos.push({
            employee_id: l.employee_id,
            job_id: l.job_id,
            tipo: "reagendado",
            descricao: `${descrever(l)} (antes: ${diaSemana(a.data)} ${dataCurta(a.data)})`,
          });
        }
      }
    }
    return { ...l, ...extra };
  });

  if (upserts.length) {
    const { error } = await db.from("visitas").upsert(upserts, { onConflict: "job_id" });
    if (error) return erro(error);
  }

  // O que sumiu da lista
  const presentes = new Set(ids);
  let concluidos = 0;
  const sumiram = (ativos ?? []).filter((a) => !presentes.has(a.job_id));
  for (const a of sumiram) {
    const futuro = a.data > hoje;
    if (futuro) {
      marcarRemovido(a);
    } else {
      concluidos++;
    }
    const { error } = await db
      .from("visitas")
      .update(futuro ? { status: "removido", removido_em: agora, atualizado_em: agora } : { status: "concluido", atualizado_em: agora })
      .eq("job_id", a.job_id);
    if (error) return erro(error);
  }

  if (eventos.length) {
    const { error } = await db.from("eventos").insert(eventos);
    if (error) return erro(error);
  }

  // Notificações de trabalhos removidos
  let notificacoes = 0;
  if (removidosPorEmployee.size) {
    const usuarios = await usuariosPorEmployee([...removidosPorEmployee.keys()]);
    for (const [employeeId, lista] of removidosPorEmployee) {
      const userIds = usuarios.get(employeeId) ?? [];
      if (!userIds.length) continue;
      const aviso =
        lista.length === 1
          ? { title: "⚠️ Trabalho saiu da sua agenda", body: lista[0].descricao, url: `/dia/${lista[0].data}` }
          : {
              title: `⚠️ ${lista.length} trabalhos saíram da sua agenda`,
              body: lista.map((x) => "• " + x.descricao).join("\n"),
              url: "/",
            };
      const r = await enviarPush(userIds, { ...aviso, tag: `removido-${Date.now()}` });
      notificacoes += r.enviados;
    }
  }

  return NextResponse.json({
    conta,
    recebidos: linhas.length,
    reagendados,
    removidos: eventos.filter((e) => e.tipo === "removido").length,
    concluidos,
    notificacoes,
  });
}

function descrever(l: Linha) {
  const periodo = ehManha(l) ? "manhã" : "tarde";
  return `${l.movel ?? "Trabalho"} – ${l.bairro ?? "?"} – ${diaSemana(l.data)} ${dataCurta(l.data)} ${periodo} – ${reais(l.valor_centavos)}`;
}

function erro(e: { message: string }) {
  console.error(e);
  return NextResponse.json({ erro: e.message }, { status: 500 });
}
