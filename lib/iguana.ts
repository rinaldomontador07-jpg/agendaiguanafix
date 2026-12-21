/** Formato de cada visita que a API da IguanaFix devolve (só os campos usados) */
export type VisitaIguana = {
  id: number;
  jobId: number;
  whenDdMmYyyy: string;
  whenTimeFrom?: number;
  whenTimeTo?: number;
  moment?: string;
  address?: { fullAddress?: string; complement?: string };
  customerName?: string;
  phone?: string;
  locationName?: string;
  lat?: number;
  lng?: number;
  jobTitle?: string;
  jobCode?: string;
  jobDescription?: string;
  amountToBePaidInCents?: number;
  assignedEmployee?: { id: number; name: string } | null;
  finished?: boolean;
  jobFinished?: boolean;
};

/** "30/12/2026" -> "2026-12-30" */
export function dataISO(ddmmyyyy: string) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ddmmyyyy?.trim() ?? "");
  if (!m) throw new Error(`Data inválida: ${ddmmyyyy}`);
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** "Granja Julieta - São Paulo, SP" -> "Granja Julieta" */
export function bairro(v: VisitaIguana) {
  return (v.locationName ?? "").split(" - ")[0].trim() || null;
}

/**
 * Nome do(s) móvel(is). Vem de jobDescription:
 * "| [891043748] Mesa Jantar 2,50m ... (x1) |<br/>MM: ..."  ->  "Mesa Jantar 2,50m ..."
 * Se tiver mais de um item, junta com " + ". Quantidade >1 aparece como "2x Nome".
 */
export function movel(v: VisitaIguana) {
  const itens: string[] = [];
  const re = /\[[^\]]*\]\s*(.+?)\s*\(x(\d+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(v.jobDescription ?? ""))) {
    const qtd = Number(m[2]);
    itens.push(qtd > 1 ? `${qtd}x ${m[1]}` : m[1]);
  }
  if (itens.length) return itens.join(" + ");
  // Plano B: usa o título, tirando "Montagem de Móveis - " e " em Bairro, CEP: ..."
  const t = (v.jobTitle ?? "").replace(/^Montagem de M[óo]veis\s*-\s*/i, "").replace(/\s+em\s+[^,]+,\s*CEP:.*$/i, "");
  return t.trim() || null;
}

/** "| [123] Mesa (x1) |<br/>MM: Montagem" -> texto em linhas, sem símbolos */
export function limparDescricao(texto?: string) {
  return (texto ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\|/g, " ")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** Converte a visita da API em uma linha da tabela "visitas" (sem mexer na dificuldade) */
export function paraLinha(v: VisitaIguana, conta: string) {
  return {
    job_id: v.jobId,
    visit_id: v.id,
    conta,
    employee_id: v.assignedEmployee?.id ?? null,
    employee_nome: v.assignedEmployee?.name?.trim() ?? null,
    data: dataISO(v.whenDdMmYyyy),
    periodo: v.moment ?? (Number(v.whenTimeFrom) < 12 ? "MORNING" : "AFTERNOON"),
    hora_inicio: v.whenTimeFrom ?? null,
    hora_fim: v.whenTimeTo ?? null,
    bairro: bairro(v),
    movel: movel(v),
    titulo: v.jobTitle ?? null,
    endereco: v.address?.fullAddress ?? null,
    codigo: v.jobCode ?? null,
    lat: v.lat ?? null,
    lng: v.lng ?? null,
    valor_centavos: v.amountToBePaidInCents ?? null,
    cliente_nome: v.customerName?.trim() || null,
    telefone: v.phone?.trim() || null,
    complemento: v.address?.complement?.trim() || null,
    descricao: limparDescricao(v.jobDescription) || null,
  };
}
