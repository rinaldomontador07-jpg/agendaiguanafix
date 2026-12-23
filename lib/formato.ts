export type Dificuldade = "facil" | "facil_medio" | "medio" | "dificil";

export const DIFICULDADES: { valor: Dificuldade; rotulo: string; cor: string }[] = [
  { valor: "facil", rotulo: "Fácil", cor: "#16a34a" },
  { valor: "facil_medio", rotulo: "Fácil-médio", cor: "#65a30d" },
  { valor: "medio", rotulo: "Médio", cor: "#d97706" },
  { valor: "dificil", rotulo: "Difícil", cor: "#dc2626" },
];

export const corDificuldade = (d: Dificuldade | null) =>
  DIFICULDADES.find((x) => x.valor === d)?.cor ?? "#a1a1aa";

export const rotuloDificuldade = (d: Dificuldade | null) =>
  DIFICULDADES.find((x) => x.valor === d)?.rotulo ?? "Sem nota";

export type Visita = {
  job_id: number;
  data: string; // YYYY-MM-DD
  periodo: string;
  hora_inicio: number | null;
  hora_fim: number | null;
  bairro: string | null;
  movel: string | null;
  endereco: string | null;
  codigo: string | null;
  employee_nome: string | null;
  foto_url: string | null;
  fotos: string[] | null;
  lat: number | null;
  lng: number | null;
  valor_centavos: number | null;
  dificuldade: Dificuldade | null;
  data_anterior: string | null;
  reagendado_em: string | null;
};

export const reais = (centavos: number | null | undefined) =>
  ((centavos ?? 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Hoje no fuso de São Paulo, em YYYY-MM-DD */
export const hojeSP = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export const somarDias = (iso: string, dias: number) => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const SEMANA_LONGA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

export const diaSemana = (iso: string, longo = false) =>
  (longo ? SEMANA_LONGA : SEMANA)[new Date(iso + "T12:00:00Z").getUTCDay()];

export const dataCurta = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);

/** Máximo de trabalhos por dia para cada profissional */
export const LIMITE_POR_DIA = 6;

/** "elias ferreira da silva " -> "Elias" */
export const primeiroNome = (n: string | null) => {
  const p = (n ?? "").trim().split(/\s+/)[0] ?? "";
  return p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : "?";
};

export const ehManha = (v: { periodo: string; hora_inicio: number | null }) =>
  v.periodo === "MORNING" || (v.periodo !== "AFTERNOON" && (v.hora_inicio ?? 0) < 12);

export const horario = (v: { hora_inicio: number | null; hora_fim: number | null }) =>
  v.hora_inicio != null && v.hora_fim != null ? `${v.hora_inicio}h–${v.hora_fim}h` : "";

/**
 * Agrupa trabalhos do MESMO endereço (rua + número; o complemento/apartamento não conta).
 * Mantém a ordem da lista: cada grupo aparece onde está o seu primeiro trabalho.
 */
export function agruparPorEndereco<T extends { job_id: number; endereco: string | null }>(lista: T[]): T[][] {
  const grupos = new Map<string, T[]>();
  for (const v of lista) {
    const chave = v.endereco?.toLowerCase().replace(/\s+/g, " ").trim() || `sem-endereco-${v.job_id}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), v]);
  }
  return [...grupos.values()];
}
