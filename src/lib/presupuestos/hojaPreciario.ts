import type ExcelJS from "exceljs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todasLasFilas } from "./datos";
import { aplicarFuente } from "./exportar";

export interface FilaPreciario {
  codigo: string | null;
  nombre: string;
  unidad: string;
  precio: number | null;
  proveedor: string | null;
  presentacion: string | null;
  fecha_precio: string | null;
  observaciones: string | null;
  pres_rubros_materiales: { prefijo: string; nombre: string; orden: number } | null;
}

/** Todos los materiales, ordenados por rubro y código. */
export async function cargarPreciario(supabase: SupabaseClient) {
  const materiales = await todasLasFilas<FilaPreciario>((a, b) =>
    supabase
      .from("pres_materiales")
      .select("codigo, nombre, unidad, precio, proveedor, presentacion, fecha_precio, observaciones, pres_rubros_materiales(prefijo, nombre, orden)")
      .order("nombre")
      .order("id")
      .range(a, b),
  );
  const orden = (m: FilaPreciario) => m.pres_rubros_materiales?.orden ?? Infinity;
  materiales.sort((a, b) => (orden(a) === orden(b) ? 0 : orden(a) - orden(b)) || (a.codigo ?? "").localeCompare(b.codigo ?? "", "es", { numeric: true }));
  return materiales;
}

/** Agrega la hoja PRECIARIO con el mismo formato que se importa. */
export function agregarHojaPreciario(wb: ExcelJS.Workbook, materiales: FilaPreciario[]) {
  const ws = wb.addWorksheet("PRECIARIO", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "CÓDIGO", width: 12 },
    { header: "RUBRO", width: 32 },
    { header: "MATERIAL", width: 55 },
    { header: "UNIDAD", width: 12 },
    { header: "PRECIO SIN IVA", width: 20 },
    { header: "PROVEEDOR", width: 28 },
    { header: "PRESENTACIÓN", width: 36 },
    { header: "FECHA DEL PRECIO", width: 18 },
    { header: "OBSERVACIONES", width: 50 },
  ];
  for (const m of materiales) {
    const f = ws.addRow([
      m.codigo ?? "", m.pres_rubros_materiales?.nombre ?? "", m.nombre, m.unidad, m.precio == null ? null : Number(m.precio), m.proveedor ?? "",
      m.presentacion ?? "", m.fecha_precio ?? "", m.observaciones ?? "",
    ]);
    f.getCell(5).numFmt = '"$" #,##0.00';
  }
  aplicarFuente(ws, new Set([1]));
}
