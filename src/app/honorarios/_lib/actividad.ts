import { campoLlamado, llamar, obtenerCampos, textoCampo, type CampoClickUp } from "@/lib/clickup";
import { moverMes, type FechaActividad } from "./calculo";

type Tarea = {
  id: string;
  date_created?: string | null;
  date_updated?: string | null;
  date_closed?: string | null;
  due_date?: string | null;
  custom_fields?: (CampoClickUp & { value?: unknown })[];
};
const CAMPO_FECHA = { creacion: "date_created", vencimiento: "due_date", cierre: "date_closed", actualizacion: "date_updated" } as const;
/** Filtro de ClickUp que achica lo que hay que leer. No tiene uno por fecha de cierre: lo que se cerró en el mes se modificó desde entonces. */
const FILTRO = { creacion: "date_created", vencimiento: "due_date", cierre: "date_updated", actualizacion: "date_updated" } as const;

const inicio = (periodo: string) => new Date(`${periodo}T00:00:00-03:00`).getTime();

export interface ResultadoActividad {
  cantidad: number;
  monto: number;
  detalle: Record<string, number>;
}

/** Valor del campo Pago de una tarea: null si está vacío. */
export function leerPago(campo: CampoClickUp & { value?: unknown }): { texto: string; monto: number } | null {
  if (campo.type === "number" || campo.type === "currency") {
    const monto = Number(campo.value ?? 0);
    return monto ? { texto: "Con importe", monto } : null;
  }
  if (campo.type === "checkbox") return String(campo.value) === "true" ? { texto: "Marcado", monto: 0 } : null;
  const texto = textoCampo(campo);
  return texto ? { texto: campo.type === "date" ? "Con fecha" : texto.slice(0, 60), monto: 0 } : null;
}

/** Cuenta las tareas del mes de una lista que tienen completo el campo Pago y, si es un número, suma los importes. */
export async function actividadDeLista(listId: string, periodo: string, nombreCampo: string, segun: FechaActividad): Promise<ResultadoActividad> {
  const campo = campoLlamado(await obtenerCampos(listId, AbortSignal.timeout(20_000)), nombreCampo);
  if (!campo) throw new Error(`la lista no tiene un campo "${nombreCampo}"`);
  const [desde, hasta] = [inicio(periodo), inicio(moverMes(periodo, 1))];
  // Si Pago es una fecha, esa es la que dice de qué mes es
  const porCampo = campo.type === "date";
  const filtro = porCampo
    ? ""
    : `&${FILTRO[segun]}_gt=${desde - 1}${segun === "creacion" || segun === "vencimiento" ? `&${FILTRO[segun]}_lt=${hasta}` : ""}`;
  const r: ResultadoActividad = { cantidad: 0, monto: 0, detalle: {} };
  for (let pagina = 0; pagina < 100; pagina++) {
    const { tasks, last_page } = await llamar<{ tasks: Tarea[]; last_page?: boolean }>(
      `/list/${listId}/task?page=${pagina}&include_closed=true&subtasks=true${filtro}`,
      { signal: AbortSignal.timeout(45_000) },
    );
    for (const t of tasks) {
      const c = t.custom_fields?.find((x) => x.id === campo.id);
      const pago = c && leerPago(c);
      if (!pago) continue;
      const fecha = Number(porCampo ? c.value : t[CAMPO_FECHA[segun]]);
      if (!(fecha >= desde && fecha < hasta)) continue;
      r.cantidad++;
      r.monto += pago.monto;
      r.detalle[pago.texto] = (r.detalle[pago.texto] ?? 0) + 1;
    }
    if (last_page ?? tasks.length < 100) return r;
  }
  throw new Error("la lista tiene demasiadas tareas");
}
