import { NextRequest, NextResponse } from "next/server";
import { paraLinha, type VisitaIguana } from "@/lib/iguana";
import { enviarPush, supabaseAdmin, destinatariosDaConta } from "@/lib/servidor";
import { dataCurta, diaSemana, ehManha, hojeSP, reais } from "@/lib/formato";

export const dynamic = "force-dynamic";

type Linha = ReturnType<typeof paraLinha> & { status?: string };

/**
 * Recebe do n8n a agenda de UMA conta da IguanaFix e sincroniza com o banco.
 *
 * Chamada: POST /api/sync?conta=rinaldo
 *   header  x-sync-secret: <SYNC_SECRET>
 *   corpo   { success: true, data: { visits: [...] } }  (todas as páginas juntas)
 *
 * Regras (o dono do trabalho é a CONTA, não o colaborador em que ele está registrado):
 *  - trabalho novo                       -> entra na agenda
 *  - mesmo jobId com outra data/período  -> reagendado (sem notificação)
 *  - mudou só o colaborador              -> só atualiza (sem notificação)
 *  - jobId sumiu e a data era FUTURA     -> removido (notifica)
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

  const conta = (req.nextUrl.searchParams.get("conta") || corpo.conta || "").trim().toLowerCase();
  if (!conta) return NextResponse.json({ erro: "informe ?conta=" }, { status: 400 });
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
    if (!v?.jobId || v.finished || v.jobFinished) continue;
    if (!porJob.has(v.jobId)) porJob.set(v.jobId, paraLinha(v, conta));
  }
  const linhas = [...porJob.values()];
  const ids = linhas.map((l) => l.job_id);

  // O que já estava ativo no banco para essa conta
  const { data: ativos, error: e1 } = await db.from("visitas").select("*").eq("conta", conta).eq("status", "ativo");
  if (e1) return erro(e1);
  const antigos = new Map<number, Linha>((ativos ?? []).map((a) => [a.job_id, a]));

  // Proteção: a API devolveu lista vazia mas havia vários trabalhos futuros -> provável falha, não mexe
  const futurosAtivos = (ativos ?? []).filter((a) => a.data > hoje);
  if (linhas.length === 0 && futurosAtivos.length >= 2) {
    return NextResponse.json({ ignorado: true, motivo: "lista vazia suspeita" });
  }

  const eventos: { conta: string; job_id: number; tipo: string; descricao: string }[] = [];
  const removidos: { descricao: string; data: string }[] = [];

  const upserts = linhas.map((l) => {
    const a = antigos.get(l.job_id);
    const extra: Record<string, unknown> = { status: "ativo", removido_em: null, atualizado_em: agora };
    if (a && (a.data !== l.data || a.periodo !== l.periodo)) {
      extra.data_anterior = a.data;
      extra.reagendado_em = agora;
      eventos.push({
        conta,
        job_id: l.job_id,
        tipo: "reagendado",
        descricao: `${descrever(l)} (antes: ${diaSemana(a.data)} ${dataCurta(a.data)})`,
      });
    }
    return { ...l, ...extra };
  });

  if (upserts.length) {
    let { error } = await db.from("visitas").upsert(upserts, { onConflict: "job_id" });
    if (error && /column/i.test(error.message)) {
      // Banco ainda sem as colunas novas (cliente, telefone...): grava sem elas até o SQL ser rodado
      const semNovas = upserts.map(({ cliente_nome, telefone, complemento, descricao, ...resto }) => resto);
      ({ error } = await db.from("visitas").upsert(semNovas, { onConflict: "job_id" }));
    }
    if (error) return erro(error);
  }

  // O que sumiu da lista
  const presentes = new Set(ids);
  let concluidos = 0;
  for (const a of (ativos ?? []).filter((x) => !presentes.has(x.job_id))) {
    const futuro = a.data > hoje;
    if (futuro) {
      const descricao = descrever(a);
      removidos.push({ descricao, data: a.data });
      eventos.push({ conta, job_id: a.job_id, tipo: "removido", descricao });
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

  // Notificação dos removidos
  let notificacoes = 0;
  if (removidos.length) {
    const { donos, outros, nomeDono } = await destinatariosDaConta(conta);
    const montar = (de: string) =>
      removidos.length === 1
        ? {
            title: `⚠️ Trabalho saiu ${de}`,
            body: removidos[0].descricao,
            url: `/dia/${removidos[0].data}?conta=${conta}`,
          }
        : {
            title: `⚠️ ${removidos.length} trabalhos saíram ${de}`,
            body: removidos.map((x) => "• " + x.descricao).join("\n"),
            url: `/?conta=${conta}`,
          };
    const tag = `removido-${conta}-${Date.now()}`;
    notificacoes =
      (await enviarPush(donos, { ...montar("da sua agenda"), tag })).enviados +
      (await enviarPush(outros, { ...montar(`da agenda do ${nomeDono}`), tag })).enviados;
  }

  return NextResponse.json({
    conta,
    recebidos: linhas.length,
    reagendados: eventos.filter((e) => e.tipo === "reagendado").length,
    removidos: removidos.length,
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
