import ExcelJS from "exceljs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { numero, sinFiltrosDeTablas, texto } from "./excel";
import { claveTexto } from "./texto";
import { todasLasFilas } from "./datos";

export interface MaterialExcel {
  codigo: string | null;
  nombre: string;
  unidad: string | null;
  precio: number | null;
  proveedor: string | null;
}

/**
 * Lee un Excel de precios de materiales. Busca, en la hoja "PRECIARIO" / "MATERIALES" o en la primera que
 * tenga encabezados, las columnas MATERIAL (o DESCRIPCIÓN), UNIDAD, PRECIO y, si están, CÓDIGO y PROVEEDOR.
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
  sinPrecio: number;
  ambiguos: string[];
}

interface MaterialDB { id: string; nombre: string; unidad: string; precio: number | null; codigo: string | null; proveedor: string | null }

/** Compara el Excel con el preciario y, si `aplicar`, actualiza precios y agrega los materiales nuevos. */
export async function importarPreciario(
  supabase: SupabaseClient,
  leido: { materiales: MaterialExcel[]; hoja: string },
  agregarNuevos: boolean,
  aplicar: boolean,
): Promise<ResumenPreciario> {
  const db = await todasLasFilas<MaterialDB>((a, b) =>
    supabase.from("pres_materiales").select("id, nombre, unidad, precio, codigo, proveedor").range(a, b),
  );
  const resumen: ResumenPreciario = { hoja: leido.hoja, filas: leido.materiales.length, actualizados: 0, sinCambios: 0, nuevos: [], sinPrecio: 0, ambiguos: [] };
  const actualizar: MaterialDB[] = [];
  const insertar: Omit<MaterialDB, "id">[] = [];
  const vistos = new Set<string>();

  for (const m of leido.materiales) {
    if (m.precio == null) resumen.sinPrecio++;
    const mismos = db.filter((x) => claveTexto(x.nombre) === claveTexto(m.nombre) && (!m.unidad || x.unidad.toUpperCase() === m.unidad));
    if (mismos.length > 1) {
      resumen.ambiguos.push(m.nombre);
      continue;
    }
    const existe = mismos[0];
    if (existe) {
      if (vistos.has(existe.id)) continue;
      vistos.add(existe.id);
      const nuevo = {
        ...existe,
        precio: m.precio ?? existe.precio,
        codigo: m.codigo ?? existe.codigo,
        proveedor: m.proveedor ?? existe.proveedor,
      };
      if (Number(nuevo.precio ?? -1) !== Number(existe.precio ?? -1) || nuevo.codigo !== existe.codigo || nuevo.proveedor !== existe.proveedor) {
        resumen.actualizados++;
        actualizar.push(nuevo);
      } else resumen.sinCambios++;
    } else if (agregarNuevos) {
      const clave = `${claveTexto(m.nombre)}|${m.unidad ?? "U"}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      resumen.nuevos.push(m.nombre);
      insertar.push({ nombre: m.nombre, unidad: m.unidad ?? "U", precio: m.precio, codigo: m.codigo, proveedor: m.proveedor });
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
