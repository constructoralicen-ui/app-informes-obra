import ExcelJS from "exceljs";
import JSZip from "jszip";
import { diceSinIva } from "./iva";
import { claveTexto as normal } from "./texto";

/** Rubro de la planilla madre con sus tareas, tal como viene del Excel. */
export interface RubroExcel {
  codigo: string;
  nombre: string;
  tareas: TareaExcel[];
}

export interface TareaExcel {
  nombre: string;
  unidad: string;
  subtitulo: string | null;
  /** null = celda vacía en el Excel (se conserva el precio que ya tiene la app) */
  precio_material: number | null;
  precio_mano_obra: number | null;
  /** El precio de materiales es una fórmula: sale del preciario. */
  material_con_formula: boolean;
}

export interface ConsumoExcel {
  rubro: string;
  tarea: string;
  material: string;
  unidad: string;
  consumo: number;
  desperdicio: number;
  observaciones: string | null;
}

export interface PlanillaExcel {
  rubros: RubroExcel[];
  consumos: ConsumoExcel[];
  avisos: string[];
  /** El encabezado aclara que los precios de materiales ya están sin IVA. */
  sinIva: boolean;
}

/** Texto de una celda de ExcelJS (fórmulas, texto enriquecido, vínculos). */
export function texto(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object") {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join("").trim();
    if ("result" in o) return texto(o.result);
    if ("text" in o) return texto(o.text);
    if ("formula" in o || "sharedFormula" in o) return "";
    if ("error" in o) return "";
  }
  return String(v).trim();
}

/** Número de una celda: acepta 1234.5, "1.234,50", "$ 1234" o el resultado de una fórmula. */
export function numero(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "object" && !(v instanceof Date)) {
    const o = v as Record<string, unknown>;
    if ("result" in o) return numero(o.result);
    return null;
  }
  let s = String(v).replace(/[$\s]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}


const esFormula = (v: unknown) => typeof v === "object" && v != null && ("formula" in v || "sharedFormula" in v);

/** Busca una hoja por nombre, sin importar prefijo (FT-/BK-), mayúsculas ni tildes. */
function hoja(wb: ExcelJS.Workbook, ...nombres: string[]) {
  const nombreDe = (w: ExcelJS.Worksheet) => normal(w.name).replace(/^(ft|bk)\s*-\s*/, "");
  // En orden de preferencia: el primer nombre que exista gana (aunque haya otras hojas con nombres viejos)
  for (const n of nombres.map(normal)) {
    const w = wb.worksheets.find((x) => nombreDe(x) === n);
    if (w) return w;
  }
  return undefined;
}

/**
 * ExcelJS falla al leer tablas de Excel con filtros ("Cannot set properties of undefined (setting
 * 'filterButton')"). Como no necesitamos los filtros, se sacan de las tablas antes de leer el archivo.
 */
export async function sinFiltrosDeTablas(datos: ArrayBuffer): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(datos);
  const tablas = Object.keys(zip.files).filter((n) => /^xl\/tables\/[^/]+\.xml$/i.test(n));
  if (!tablas.length) return datos;
  for (const n of tablas) {
    const xml = await zip.file(n)!.async("string");
    zip.file(n, xml.replace(/<autoFilter\b[^>]*\/>/g, "").replace(/<autoFilter\b[\s\S]*?<\/autoFilter>/g, ""));
  }
  return zip.generateAsync({ type: "arraybuffer" });
}

/**
 * Lee el Excel madre de presupuestos:
 * - Hoja "LISTA MADRE": col A código de rubro (fila de rubro), B nombre, C unidad, E precio unitario de
 *   materiales, G precio unitario de mano de obra. Las filas con nombre y sin unidad son subtítulos.
 * - Hoja "MATERIALES POR TAREAS" (opcional): rubro, tarea, unidad, material, unidad material, consumo,
 *   desperdicio, …, observaciones.
 */
export async function leerPlanillaMadre(datos: ArrayBuffer): Promise<PlanillaExcel> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await sinFiltrosDeTablas(datos)) as unknown as Parameters<typeof wb.xlsx.load>[0]);
  const avisos: string[] = [];

  const madre = hoja(wb, "lista madre", "planilla madre", "planilla actualizada.2", "planilla actualizada");
  if (!madre) throw new Error('No encontré la hoja "LISTA MADRE" en el archivo.');

  // Fila de encabezados: la que dice "UNIDAD" en la columna C (normalmente la 2)
  let inicio = 3;
  for (let r = 1; r <= 10; r++) {
    if (normal(texto(madre.getRow(r).getCell(3).value)) === "unidad") {
      inicio = r + 1;
      break;
    }
  }

  let sinIva = false;
  for (let r = 1; r < inicio; r++) sinIva ||= diceSinIva(texto(madre.getRow(r).getCell(5).value));

  const rubros: RubroExcel[] = [];
  let actual: RubroExcel | null = null;
  let subtitulo: string | null = null;
  const vistos = new Set<string>();
  for (let r = inicio; r <= madre.rowCount; r++) {
    const row = madre.getRow(r);
    const codigo = texto(row.getCell(1).value);
    const nombre = texto(row.getCell(2).value).replace(/\s+/g, " ");
    const unidad = texto(row.getCell(3).value).toUpperCase();
    if (!nombre) continue;
    if (codigo) {
      actual = { codigo, nombre, tareas: [] };
      rubros.push(actual);
      subtitulo = null;
      vistos.clear();
      continue;
    }
    if (!actual) continue;
    if (!unidad) {
      subtitulo = nombre;
      continue;
    }
    const clave = normal(nombre);
    if (vistos.has(clave)) {
      avisos.push(`"${nombre}" aparece dos veces en ${actual.nombre}: se tomó la primera.`);
      continue;
    }
    vistos.add(clave);
    actual.tareas.push({
      nombre,
      unidad,
      subtitulo,
      precio_material: numero(row.getCell(5).value),
      precio_mano_obra: numero(row.getCell(7).value),
      material_con_formula: esFormula(row.getCell(5).value),
    });
  }
  if (!rubros.length) throw new Error("La hoja de la lista madre no tiene rubros (filas con código en la columna A).");

  const consumos: ConsumoExcel[] = [];
  const mat = hoja(wb, "materiales por tareas", "materiales por tarea");
  if (mat) {
    let cab = 0;
    const col: Record<string, number> = {};
    for (let r = 1; r <= 10 && !cab; r++) {
      const row = mat.getRow(r);
      row.eachCell((c, i) => {
        const t = normal(texto(c.value));
        if (t === "tarea") cab = r;
        if (t) col[t] = i;
      });
      if (!cab) for (const k of Object.keys(col)) delete col[k];
    }
    const c = (k: string, def: number) => col[k] ?? def;
    if (cab) {
      for (let r = cab + 1; r <= mat.rowCount; r++) {
        const row = mat.getRow(r);
        const tarea = texto(row.getCell(c("tarea", 2)).value).replace(/\s+/g, " ");
        const material = texto(row.getCell(c("material", 4)).value).replace(/\s+/g, " ");
        const consumo = numero(row.getCell(c("consumo por unidad", 6)).value);
        if (!tarea || !material || consumo == null) continue;
        consumos.push({
          rubro: texto(row.getCell(c("rubro", 1)).value),
          tarea,
          material,
          unidad: texto(row.getCell(c("unidad material", 5)).value).toUpperCase() || "U",
          consumo,
          desperdicio: numero(row.getCell(c("desperdicio", 7)).value) ?? 0,
          observaciones: texto(row.getCell(c("observaciones", 10)).value) || null,
        });
      }
    }
  } else {
    avisos.push('No encontré la hoja "MATERIALES POR TAREAS": los consumos no se tocan.');
  }

  return { rubros, consumos, avisos, sinIva };
}

export { claveTexto } from "./texto";
