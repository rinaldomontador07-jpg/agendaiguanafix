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
  const tagLote = `removido-${conta}-${Date.now()}`; // identifica a notificação deste lote no celular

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

  // Trabalhos que tinham "saído" e voltaram (o cliente reagendou e você aceitou)
  const { data: removidosAntes } = await db
    .from("visitas")
    .select("job_id, data, periodo")
    .eq("conta", conta)
    .eq("status", "removido")
    .gte("removido_em", new Date(Date.now() - 30 * 86400_000).toISOString());
  const naLista = new Set(ids);
  const voltaram = new Map<number, { data: string; periodo: string }>(
    (removidosAntes ?? []).filter((r) => naLista.has(r.job_id)).map((r) => [r.job_id, r]),
  );

  const eventos: { conta: string; job_id: number; tipo: string; descricao: string; push_tag?: string }[] = [];
  const removidos: { descricao: string; data: string }[] = [];

  const upserts = linhas.map((l) => {
    const a = antigos.get(l.job_id) ?? voltaram.get(l.job_id);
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
      eventos.push({ conta, job_id: a.job_id, tipo: "removido", descricao, push_tag: tagLote });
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
    let { error } = await db.from("eventos").insert(eventos);
    if (error && /column/i.test(error.message)) {
      // Banco ainda sem a coluna push_tag: grava sem ela até o SQL ser rodado
      ({ error } = await db.from("eventos").insert(eventos.map(({ push_tag, ...resto }) => resto)));
    }
    if (error) return erro(error);
  }

  // Voltou para a agenda: apaga o aviso de "saiu" e troca a notificação do celular
  if (voltaram.size) {
    const jobs = [...voltaram.keys()];
    let r = await db
      .from("eventos")
      .select("id, job_id, push_tag")
      .eq("conta", conta)
      .eq("tipo", "removido")
      .is("excluido_em", null)
      .in("job_id", jobs);
    if (r.error && /column/i.test(r.error.message)) {
      r = (await db
        .from("eventos")
        .select("id, job_id")
        .eq("conta", conta)
        .eq("tipo", "removido")
        .is("excluido_em", null)
        .in("job_id", jobs)) as typeof r;
    }
    const avisos = r.data ?? [];
    if (avisos.length) {
      const { error } = await db
        .from("eventos")
        .update({ excluido_em: agora })
        .in("id", avisos.map((x) => x.id));
      if (error) return erro(error);

      const tags = [...new Set(avisos.map((x) => x.push_tag as string | null).filter((t): t is string => !!t))];
      if (tags.length) {
        const { donos } = await destinatariosDaConta(conta);
        for (const tag of tags) {
          const { data: restantes } = await db
            .from("eventos")
            .select("descricao")
            .eq("conta", conta)
            .eq("tipo", "removido")
            .eq("push_tag", tag)
            .is("excluido_em", null);
          if (restantes?.length) {
            // Ainda sobraram trabalhos desse lote: a notificação passa a listar só os que faltam
            await enviarPush(donos, {
              title:
                restantes.length === 1
                  ? "⚠️ Trabalho saiu da sua agenda"
                  : `⚠️ ${restantes.length} trabalhos saíram da sua agenda`,
              body: restantes.map((x) => (restantes.length === 1 ? x.descricao : "• " + x.descricao)).join("\n"),
              url: "/",
              tag,
              silenciosa: true,
            });
          } else {
            const textos = avisos
              .filter((x) => x.push_tag === tag)
              .map((x) => porJob.get(x.job_id as number))
              .filter((l): l is Linha => !!l)
              .map((l) => descrever(l));
            await enviarPush(donos, {
              title: "✅ Voltou para a sua agenda",
              body: textos.join("\n"),
              url: "/",
              tag,
              silenciosa: true,
              fecharEm: 8000,
            });
          }
        }
      }
    }
  }

  // Notificação dos removidos
  let notificacoes = 0;
  if (removidos.length) {
    // Só o dono da agenda recebe o push (quem só consulta a agenda dele vê os avisos dentro do app)
    const { donos } = await destinatariosDaConta(conta);
    const aviso =
      removidos.length === 1
        ? { title: "⚠️ Trabalho saiu da sua agenda", body: removidos[0].descricao, url: `/dia/${removidos[0].data}` }
        : {
            title: `⚠️ ${removidos.length} trabalhos saíram da sua agenda`,
            body: removidos.map((x) => "• " + x.descricao).join("\n"),
            url: "/",
          };
    notificacoes = (await enviarPush(donos, { ...aviso, tag: tagLote })).enviados;
  }

  // Fotos que ainda faltam: o n8n busca os detalhes dessas visitas e manda para /api/fotos.
  // Cada visita entregue fica "marcada" por 6 horas, para não repetir se a busca falhar.
  let fotosPendentes: number[] = [];
  const seisHoras = new Date(Date.now() - 6 * 3600_000).toISOString();
  const { data: pend, error: ePend } = await db
    .from("visitas")
    .select("visit_id")
    .eq("conta", conta)
    .eq("status", "ativo")
    .gte("data", hoje)
    .is("foto_url", null)
    .or(`fotos_checado_em.is.null,fotos_checado_em.lt.${seisHoras}`)
    .order("fotos_checado_em", { ascending: true, nullsFirst: true })
    .order("data", { ascending: true })
    .limit(15);
  if (!ePend && pend?.length) {
    fotosPendentes = pend.map((p) => p.visit_id as number);
    await db.from("visitas").update({ fotos_checado_em: agora }).eq("conta", conta).in("visit_id", fotosPendentes);
  }

  return NextResponse.json({
    conta,
    recebidos: linhas.length,
    reagendados: eventos.filter((e) => e.tipo === "reagendado").length,
    removidos: removidos.length,
    voltaram: voltaram.size,
    fotosPendentes,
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
