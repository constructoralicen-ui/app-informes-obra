import { unstable_cache } from "next/cache";
import type { FilaIndicador } from "./indicadores";

export const PAGINA_ICC = "https://www.indec.gob.ar/indec/web/Nivel4-Tema-3-5-33";
export const PAGINA_IPC = "https://www.indec.gob.ar/Nivel4/Tema/3/5/31";
const ARCHIVOS = "https://www.indec.gob.ar/ftp/cuadros/economia";

const CLAVES_ICC: Record<string, string> = { nivel_general: "icc", materiales: "icc_mat", mano_de_obra: "icc_mo" };

/** Lee un CSV del INDEC (separado por ";") como objetos con el nombre de cada columna. */
function leerCsv(csv: string, columnas: string[]): Record<string, string>[] {
  const [encabezado, ...lineas] = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean).map((l) => l.split(";"));
  const faltan = columnas.filter((c) => !encabezado?.includes(c));
  if (faltan.length) throw new Error(`El archivo del INDEC cambió: faltan las columnas ${faltan.join(", ")}`);
  return lineas.map((celdas) => Object.fromEntries(encabezado.map((c, i) => [c, celdas[i] ?? ""])));
}

function fila(periodo: string, indicador: string, indice: string): FilaIndicador[] {
  const valor = Number(indice.replace(",", "."));
  return valor > 0 ? [{ periodo, indicador, valor, variacion: null }] : [];
}

/** ICC: una línea por mes y capítulo, con fecha "1/11/2026". */
export function filasIcc(csv: string): FilaIndicador[] {
  return leerCsv(csv, ["periodo", "nivel_general_aperturas", "indice_icc"]).flatMap((r) => {
    const fecha = r.periodo.match(/^1\/(\d{1,2})\/(\d{4})$/);
    const clave = CLAVES_ICC[r.nivel_general_aperturas];
    return fecha && clave ? fila(`${fecha[2]}-${fecha[1].padStart(2, "0")}-01`, clave, r.indice_icc) : [];
  });
}

/** IPC: una línea por mes, división y región, con período "202611". Solo interesa el nivel general nacional. */
export function filasIpc(csv: string): FilaIndicador[] {
  return leerCsv(csv, ["Codigo", "Periodo", "Indice_IPC", "Region"]).flatMap((r) => {
    if (r.Codigo !== "0" || r.Region !== "Nacional" || !/^\d{6}$/.test(r.Periodo)) return [];
    return fila(`${r.Periodo.slice(0, 4)}-${r.Periodo.slice(4)}-01`, "ipc", r.Indice_IPC);
  });
}

async function descargar(archivo: string, leer: (csv: string) => FilaIndicador[]) {
  const res = await fetch(`${ARCHIVOS}/${archivo}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const filas = leer(await res.text());
  if (!filas.length) throw new Error("El archivo del INDEC no trajo valores");
  return filas;
}

// Se guardan las filas ya leídas y no el archivo: el del IPC pesa más de 1 MB. Los errores no se guardan.
const seisHoras = { revalidate: 6 * 60 * 60 };
const iccGuardado = unstable_cache(() => descargar("indice_icc_general_capitulos.csv", filasIcc), ["indec-icc"], seisHoras);
const ipcGuardado = unstable_cache(() => descargar("serie_ipc_divisiones.csv", filasIpc), ["indec-ipc"], seisHoras);

const sinCortar = (nombre: string, filas: Promise<FilaIndicador[]>) =>
  filas.catch((e): FilaIndicador[] => {
    console.error(`No se pudo obtener el ${nombre} del INDEC:`, e);
    return [];
  });

/** Índices publicados. Lista vacía si el INDEC no responde: la carga manual sigue funcionando. */
export const obtenerIcc = () => sinCortar("ICC", iccGuardado());
export const obtenerIpc = () => sinCortar("IPC", ipcGuardado());
