/** Indicadores de mercado que se cargan cada mes en Ajustes. */
export type Grupo = "material" | "mano_obra" | "referencia";
export type Familia = "cac" | "icc" | "ipc" | "uocra";

export interface Indicador {
  clave: string;
  nombre: string;
  familia: Familia;
  grupo: Grupo;
  /** Qué se carga en "valor": el número del índice o un precio (valor hora). */
  valor: string;
  fuente: string;
}

const CAMARCO = "Cámara Argentina de la Construcción";

/** Ordenados por familia; dentro de cada una: materiales, mano de obra y general. */
export const INDICADORES: Indicador[] = [
  { clave: "uocra", nombre: "UOCRA - oficial", familia: "uocra", grupo: "mano_obra", valor: "Valor hora ($)", fuente: "Acuerdo paritario homologado (uocra.org)" },
  { clave: "cac_mat", nombre: "CAC - materiales", familia: "cac", grupo: "material", valor: "Índice", fuente: CAMARCO },
  { clave: "cac_mo", nombre: "CAC - mano de obra", familia: "cac", grupo: "mano_obra", valor: "Índice", fuente: CAMARCO },
  { clave: "cac", nombre: "CAC - general", familia: "cac", grupo: "referencia", valor: "Índice", fuente: CAMARCO },
  { clave: "icc_mat", nombre: "ICC INDEC - materiales", familia: "icc", grupo: "material", valor: "Índice", fuente: "INDEC" },
  { clave: "icc_mo", nombre: "ICC INDEC - mano de obra", familia: "icc", grupo: "mano_obra", valor: "Índice", fuente: "INDEC" },
  { clave: "icc", nombre: "ICC INDEC - general", familia: "icc", grupo: "referencia", valor: "Índice", fuente: "INDEC" },
  { clave: "ipc", nombre: "IPC INDEC (inflación)", familia: "ipc", grupo: "referencia", valor: "Índice", fuente: "INDEC" },
];

/** Una fila de carga y un bloque de la evolución por cada familia. */
export const FAMILIAS: { clave: Familia; nombre: string; detalle: string }[] = [
  { clave: "cac", nombre: "CAC", detalle: CAMARCO },
  { clave: "icc", nombre: "ICC INDEC", detalle: "Costo de la construcción" },
  { clave: "ipc", nombre: "IPC INDEC", detalle: "Inflación" },
  { clave: "uocra", nombre: "UOCRA", detalle: "Valor hora del oficial" },
];

export const NOMBRE_GRUPO: Record<Grupo, string> = {
  material: "Materiales",
  mano_obra: "Mano de obra",
  referencia: "General",
};

export interface FilaIndicador {
  periodo: string; // YYYY-MM-01
  indicador: string;
  valor: number | null;
  variacion: number | null;
}

/** Mes anterior en formato YYYY-MM-01. */
export function mesAnterior(periodo: string) {
  const [a, m] = periodo.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 2, 1));
  return d.toISOString().slice(0, 10);
}

/**
 * Variación del mes de un indicador: la que se cargó directa o, si no, la que sale de comparar
 * el valor con el del mes anterior.
 */
export function variacionDe(filas: FilaIndicador[], periodo: string, clave: string): number | null {
  const fila = filas.find((f) => f.periodo === periodo && f.indicador === clave);
  if (!fila) return null;
  if (fila.variacion != null) return Number(fila.variacion);
  const previa = filas.find((f) => f.periodo === mesAnterior(periodo) && f.indicador === clave);
  if (fila.valor != null && previa?.valor) return Number(fila.valor) / Number(previa.valor) - 1;
  return null;
}

/** Promedio de las variaciones disponibles de un grupo, o null si no hay ninguna. */
export function recomendacion(filas: FilaIndicador[], periodo: string, grupo: Grupo) {
  const vals = INDICADORES.filter((i) => i.grupo === grupo)
    .map((i) => variacionDe(filas, periodo, i.clave))
    .filter((v): v is number => v != null);
  if (!vals.length) return null;
  return { promedio: vals.reduce((a, b) => a + b, 0) / vals.length, cantidad: vals.length };
}

export const pct = (v: number | null | undefined, dec = 2) =>
  v == null ? "—" : `${(v * 100).toLocaleString("es-AR", { minimumFractionDigits: dec, maximumFractionDigits: dec })} %`;

export const nombreMes = (periodo: string) =>
  new Date(`${periodo}T12:00:00`).toLocaleDateString("es-AR", { month: "long", year: "numeric" });
