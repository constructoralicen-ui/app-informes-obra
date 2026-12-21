import ExcelJS from "exceljs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { numero, sinFiltrosDeTablas, texto } from "./excel";
import { claveTexto } from "./texto";
import { todasLasFilas } from "./datos";
import { buscadorDeMateriales } from "./alias";
import { prefijoSugerido, unidadInvalida, type RubroMaterial } from "./rubrosMateriales";

export interface MaterialExcel {
  codigo: string | null;
  nombre: string;
  unidad: string | null;
  precio: number | null;
  proveedor: string | null;
  /** Rubro de compra: nombre o prefijo ("Corralón" o "COR"). */
  rubro: string | null;
}

/**
 * Lee un Excel de precios de materiales. Busca, en la hoja "PRECIARIO" / "MATERIALES" o en la primera que
 * tenga encabezados, las columnas MATERIAL (o DESCRIPCIÓN), UNIDAD, PRECIO y, si están, CÓDIGO, RUBRO y PROVEEDOR.
 */
export async function leerPreciario(datos: ArrayBuffer): Promise<{ materiales: MaterialExcel[]; hoja: string }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await sinFiltrosDeTablas(datos)) as unknown as Parameters<typeof wb.xlsx.load>[0]);
  const preferidas = wb.worksheets.filter((w) => /preciario|materiales/.test(claveTexto(w.name)));
  for (const ws of [...preferidas, ...wb.worksheets.filter((w) => !preferidas.includes(w))]) {
    for (let r = 1; r <= Math.min(20, ws.rowCount); r++) {
      const col: Record<string, number> = {};
      ws.getRow(r).eachCell((c, i) => {
        const t = claveTexto(texto(c.value));
        if (!t) return;
        if (col.nombre == null && /^(material|materiales|descripcion|nombre|insumo)\b/.test(t)) col.nombre = i;
        else if (col.precio == null && t.includes("precio")) col.precio = i;
        else if (col.unidad == null && /^(unidad|unid|u\.?|um)\b/.test(t)) col.unidad = i;
        else if (col.codigo == null && /^(codigo|cod\.?)\b/.test(t)) col.codigo = i;
        else if (col.rubro == null && t.startsWith("rubro")) col.rubro = i;
        else if (col.proveedor == null && t.startsWith("proveedor")) col.proveedor = i;
      });
      if (col.nombre == null || col.precio == null) continue;
      const materiales: MaterialExcel[] = [];
      for (let f = r + 1; f <= ws.rowCount; f++) {
        const row = ws.getRow(f);
        const nombre = texto(row.getCell(col.nombre).value).replace(/\s+/g, " ");
        if (!nombre) continue;
        materiales.push({
          nombre,
          precio: numero(row.getCell(col.precio).value),
          unidad: col.unidad ? texto(row.getCell(col.unidad).value).toUpperCase() || null : null,
          codigo: col.codigo ? texto(row.getCell(col.codigo).value) || null : null,
          proveedor: col.proveedor ? texto(row.getCell(col.proveedor).value) || null : null,
          rubro: col.rubro ? texto(row.getCell(col.rubro).value) || null : null,
        });
      }
      return { materiales, hoja: ws.name };
    }
  }
  throw new Error('No encontré una hoja con columnas "MATERIAL" y "PRECIO".');
}

export interface ResumenPreciario {
  hoja: string;
  filas: number;
  actualizados: number;
  sinCambios: number;
  nuevos: string[];
  renombrados: string[];
  sinPrecio: number;
  ambiguos: string[];
  /** Unidades que no son de un material (DIA, HS, %, GL, MES): no se agregan. */
  unidadInvalida: string[];
}

interface MaterialDB {
  id: string;
  nombre: string;
  unidad: string;
  precio: number | null;
  codigo: string | null;
  proveedor: string | null;
  rubro_id: string | null;
}

/**
 * Compara el Excel con el preciario y, si `aplicar`, actualiza los datos y agrega los materiales nuevos.
 * Cada fila se reconoce por código, por nombre y unidad, o por un nombre anterior del material.
 */
export async function importarPreciario(
  supabase: SupabaseClient,
  leido: { materiales: MaterialExcel[]; hoja: string },
  agregarNuevos: boolean,
  aplicar: boolean,
): Promise<ResumenPreciario> {
  const [db, buscar, { data: rubros, error: errorRubros }] = await Promise.all([
    todasLasFilas<MaterialDB>((a, b) =>
      supabase.from("pres_materiales").select("id, nombre, unidad, precio, codigo, proveedor, rubro_id").order("id").range(a, b),
    ),
    buscadorDeMateriales(supabase),
    supabase.from("pres_rubros_materiales").select("id, prefijo, nombre, orden").returns<RubroMaterial[]>(),
  ]);
  if (errorRubros) throw new Error(errorRubros.message);
  const resumen: ResumenPreciario = {
    hoja: leido.hoja, filas: leido.materiales.length, actualizados: 0, sinCambios: 0, nuevos: [], renombrados: [], sinPrecio: 0, ambiguos: [], unidadInvalida: [],
  };
  const actualizar: MaterialDB[] = [];
  const insertar: Omit<MaterialDB, "id">[] = [];
  const vistos = new Set<string>();
  const porId = new Map(db.map((m) => [m.id, m]));
  const porPrefijo = (p: string | null) => rubros?.find((r) => r.prefijo === p)?.id ?? null;
  const rubroDe = (m: MaterialExcel) =>
    m.rubro ? (rubros?.find((r) => r.prefijo === m.rubro!.toUpperCase() || claveTexto(r.nombre) === claveTexto(m.rubro!))?.id ?? null) : null;

  for (const m of leido.materiales) {
    if (m.precio == null) resumen.sinPrecio++;
    const conCodigo = m.codigo ? db.filter((x) => x.codigo === m.codigo && (!m.unidad || x.unidad.toUpperCase() === m.unidad)) : [];
    const mismos = db.filter((x) => claveTexto(x.nombre) === claveTexto(m.nombre) && (!m.unidad || x.unidad.toUpperCase() === m.unidad));
    if (mismos.length > 1) {
      resumen.ambiguos.push(m.nombre);
      continue;
    }
    // Primero el nombre actual, después un nombre anterior y por último el código (así se renombra desde el Excel)
    const anterior = !mismos.length && m.unidad ? buscar(m.nombre, m.unidad) : null;
    const porCodigo = !mismos.length && !anterior && conCodigo.length === 1 ? conCodigo[0] : undefined;
    const existe = mismos[0] ?? (anterior ? porId.get(anterior.id) : undefined) ?? porCodigo;
    if (existe) {
      if (vistos.has(existe.id)) continue;
      vistos.add(existe.id);
      const factor = anterior?.factor ?? 1;
      const nuevo = {
        ...existe,
        nombre: porCodigo ? m.nombre : existe.nombre,
        precio: m.precio == null ? existe.precio : factor === 1 ? m.precio : Math.round((m.precio / factor) * 100) / 100,
        // Con rubro asignado el código lo maneja la app
        codigo: existe.rubro_id ? existe.codigo : (m.codigo ?? existe.codigo),
        proveedor: m.proveedor ?? existe.proveedor,
        rubro_id: rubroDe(m) ?? existe.rubro_id,
      };
      if (porCodigo) resumen.renombrados.push(`${existe.nombre} → ${m.nombre}`);
      if (
        porCodigo ||
        Number(nuevo.precio ?? -1) !== Number(existe.precio ?? -1) ||
        nuevo.codigo !== existe.codigo ||
        nuevo.proveedor !== existe.proveedor ||
        nuevo.rubro_id !== existe.rubro_id
      ) {
        resumen.actualizados++;
        actualizar.push(nuevo);
      } else resumen.sinCambios++;
    } else if (agregarNuevos) {
      const unidad = m.unidad ?? "U";
      if (unidadInvalida(unidad)) {
        resumen.unidadInvalida.push(`${m.nombre} (${unidad})`);
        continue;
      }
      const clave = `${claveTexto(m.nombre)}|${unidad}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      resumen.nuevos.push(m.nombre);
      insertar.push({
        nombre: m.nombre, unidad, precio: m.precio, codigo: m.codigo, proveedor: m.proveedor,
        rubro_id: rubroDe(m) ?? porPrefijo(prefijoSugerido(m.nombre)),
      });
    }
  }

  if (aplicar) {
    const ahora = new Date().toISOString();
    for (let i = 0; i < actualizar.length; i += 500) {
      const { error } = await supabase.from("pres_materiales").upsert(actualizar.slice(i, i + 500).map((m) => ({ ...m, updated_at: ahora })));
      if (error) throw new Error(error.message);
    }
    for (let i = 0; i < insertar.length; i += 500) {
      const { error } = await supabase.from("pres_materiales").insert(insertar.slice(i, i + 500));
      if (error) throw new Error(error.message);
    }
  }
  return resumen;
}
