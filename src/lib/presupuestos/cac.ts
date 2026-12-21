import type { FilaIndicador } from "./indicadores";

/** Página que muestra el índice CAC y el servicio del que esa misma página saca los números. */
export const PAGINA_CAC = "https://ikiwi.net.ar/indice-cac/";
const API_CAC = "https://prestamos.ikiwi.net.ar/api/cacs";

interface RegistroCac {
  period: string; // YYYY-MM-01
  general: number;
  materials: number;
  labour_force: number;
}

const CAMPOS = [
  ["cac", "general"],
  ["cac_mat", "materials"],
  ["cac_mo", "labour_force"],
] as const;

/** Convierte la respuesta de iKiwi en filas de indicadores, salteando lo que venga incompleto. */
export function filasCac(respuesta: unknown): FilaIndicador[] {
  if (!Array.isArray(respuesta)) return [];
  return (respuesta as Partial<RegistroCac>[]).flatMap((r) => {
    if (!/^\d{4}-\d{2}-01$/.test(String(r?.period ?? ""))) return [];
    return CAMPOS.flatMap(([indicador, campo]) => {
      const valor = Number(r[campo]);
      return valor > 0 ? [{ periodo: r.period!, indicador, valor, variacion: null }] : [];
    });
  });
}

/** Índice CAC publicado. Lista vacía si iKiwi no responde: la carga manual sigue funcionando. */
export async function obtenerCac(): Promise<FilaIndicador[]> {
  try {
    const res = await fetch(API_CAC, { next: { revalidate: 6 * 60 * 60 }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return filasCac(await res.json());
  } catch (e) {
    console.error("No se pudo obtener el índice CAC de iKiwi:", e);
    return [];
  }
}

/** Une lo cargado a mano con lo publicado: lo cargado a mano tiene prioridad. */
export function combinar(cargadas: FilaIndicador[], publicadas: FilaIndicador[]): FilaIndicador[] {
  const id = (f: FilaIndicador) => `${f.periodo}|${f.indicador}`;
  const porId = new Map(publicadas.map((f) => [id(f), f]));
  for (const f of cargadas) porId.set(id(f), { ...f, valor: f.valor ?? porId.get(id(f))?.valor ?? null });
  return [...porId.values()];
}
