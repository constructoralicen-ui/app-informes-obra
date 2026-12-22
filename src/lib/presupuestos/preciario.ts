import ExcelJS from "exceljs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { numero, sinFiltrosDeTablas, texto } from "./excel";
import { diceSinIva } from "./iva";
import { claveTexto } from "./texto";
import { todasLasFilas } from "./datos";
import { buscadorDeMateriales } from "./alias";
import { parecido } from "./busqueda";
import { rubroSugerido, unidadInvalida, type RubroMaterial } from "./rubrosMateriales";

export interface MaterialExcel {
  codigo: string | null;
  nombre: string;
  unidad: string | null;
  precio: number | null;
  proveedor: string | null;
  presentacion: string | null;
  fecha_precio: string | null;
  observaciones: string | null;
  /** Rubro: nombre o prefijo del código, y los dos si viene de una fila de título ("06 | ALBAÑILERÍA"). */
  rubro: { prefijo: string | null; nombre: string } | null;
}

/** Hoja con los precios. "MATERIALES POR TAREAS" también tiene material y precio, pero son los consumos. */
const esPreciario = (nombre: string) => /preciario/.test(claveTexto(nombre));
const esConsumos = (nombre: string) => /materiales por tarea|listado de materiales/.test(claveTexto(nombre));

/**
 * Lee un Excel de precios de materiales. Busca, en la hoja "PRECIARIO" / "MATERIALES" o en la primera que
 * tenga encabezados, las columnas MATERIAL (o DESCRIPCIÓN), UNIDAD, PRECIO y, si están, CÓDIGO, RUBRO, PROVEEDOR,
 * PRESENTACIÓN, FECHA DEL PRECIO y OBSERVACIONES. El rubro también puede venir como fila de título: su código y su
 * nombre, sin unidad ni precio. Con `soloPreciario` mira únicamente la hoja PRECIARIO y devuelve null si no está.
 */
export async function leerPreciario(datos: ArrayBuffer): Promise<PreciarioExcel>;
export async function leerPreciario(datos: ArrayBuffer, soloPreciario: true): Promise<PreciarioExcel | null>;
export async function leerPreciario(datos: ArrayBuffer, soloPreciario = false): Promise<PreciarioExcel | null> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await sinFiltrosDeTablas(datos)) as unknown as Parameters<typeof wb.xlsx.load>[0]);
  const orden = (w: ExcelJS.Worksheet) => (esPreciario(w.name) ? 0 : /materiales/.test(claveTexto(w.name)) ? 1 : 2);
  const hojas = wb.worksheets
    .filter((w) => (soloPreciario ? esPreciario(w.name) : !esConsumos(w.name)))
    .sort((a, b) => orden(a) - orden(b));
  for (const ws of hojas) {
    for (let r = 1; r <= Math.min(20, ws.rowCount); r++) {
      const col: Record<string, number> = {};
      ws.getRow(r).eachCell((c, i) => {
        const t = claveTexto(texto(c.value));
        if (!t) return;
        if (col.nombre == null && /^(material|materiales|descripcion|nombre|insumo)\b/.test(t)) col.nombre = i;
        else if (col.fecha == null && t.startsWith("fecha")) col.fecha = i;
        else if (col.precio == null && t.includes("precio")) col.precio = i;
        else if (col.unidad == null && /^(unidad|unid|u\.?|um)\b/.test(t)) col.unidad = i;
        else if (col.codigo == null && /^(codigo|cod\.?)\b/.test(t)) col.codigo = i;
        else if (col.rubro == null && t.startsWith("rubro")) col.rubro = i;
        else if (col.proveedor == null && t.startsWith("proveedor")) col.proveedor = i;
        else if (col.presentacion == null && t.startsWith("presentacion")) col.presentacion = i;
        else if (col.observaciones == null && t.startsWith("observacion")) col.observaciones = i;
      });
      if (col.nombre == null || col.precio == null) continue;
      const materiales: MaterialExcel[] = [];
      let titulo: MaterialExcel["rubro"] = null;
      for (let f = r + 1; f <= ws.rowCount; f++) {
        const row = ws.getRow(f);
        const celda = (c: number | undefined) => (c ? texto(row.getCell(c).value).replace(/\s+/g, " ") || null : null);
        const nombre = celda(col.nombre);
        if (!nombre) continue;
        const codigo = celda(col.codigo);
        const unidad = celda(col.unidad)?.toUpperCase() ?? null;
        const precio = numero(row.getCell(col.precio).value);
        if (col.unidad && !unidad && precio == null && codigo && /^[a-z0-9]{2,3}$/i.test(codigo)) {
          titulo = { prefijo: codigo.toUpperCase(), nombre };
          continue;
        }
        const rubro = celda(col.rubro);
        materiales.push({
          nombre,
          precio,
          unidad,
          codigo,
          proveedor: celda(col.proveedor),
          presentacion: celda(col.presentacion),
          fecha_precio: celda(col.fecha),
          observaciones: celda(col.observaciones),
          rubro: rubro ? { prefijo: null, nombre: rubro } : titulo,
        });
      }
      return { materiales, hoja: ws.name, sinIva: diceSinIva(texto(ws.getRow(r).getCell(col.precio).value)) };
    }
  }
  if (soloPreciario) return null;
  throw new Error('No encontré una hoja con columnas "MATERIAL" y "PRECIO".');
}

export interface PreciarioExcel {
  materiales: MaterialExcel[];
  hoja: string;
  /** El encabezado aclara que los precios ya están sin IVA. */
  sinIva: boolean;
}

export interface ResumenPreciario {
  hoja: string;
  filas: number;
  actualizados: number;
  sinCambios: number;
  nuevos: string[];
  rubrosNuevos: string[];
  renombrados: string[];
  sinPrecio: number;
  ambiguos: string[];
  /** Unidades que no son de un material (DIA, HS, %, GL, MES): no se agregan. */
  unidadInvalida: string[];
  /** Mantienen el rubro o la unidad que se cambió en la app, porque el Excel todavía trae el anterior. */
  conservados: string[];
}

interface MaterialDB {
  id: string;
  nombre: string;
  unidad: string;
  precio: number | null;
  codigo: string | null;
  proveedor: string | null;
  rubro_id: string | null;
  presentacion: string | null;
  fecha_precio: string | null;
  observaciones: string | null;
  /** Rubro que decía el Excel antes de cambiarlo desde la app (migración 023). */
  rubro_excel_id?: string | null;
}

/**
 * Compara el Excel con el preciario y, si `aplicar`, actualiza los datos y agrega los materiales nuevos.
 * Cada fila se reconoce por código, por nombre y unidad, o por un nombre anterior del material.
 */
export async function importarPreciario(
  supabase: SupabaseClient,
  leido: PreciarioExcel,
  agregarNuevos: boolean,
  aplicar: boolean,
): Promise<ResumenPreciario> {
  const [db, buscar, { data: rubrosDB, error: errorRubros }] = await Promise.all([
    todasLasFilas<MaterialDB>((a, b) =>
      supabase.from("pres_materiales").select("*").order("id").range(a, b),
    ),
    buscadorDeMateriales(supabase),
    supabase.from("pres_rubros_materiales").select("id, prefijo, nombre, orden").returns<RubroMaterial[]>(),
  ]);
  if (errorRubros) throw new Error(errorRubros.message);
  const resumen: ResumenPreciario = {
    hoja: leido.hoja, filas: leido.materiales.length, actualizados: 0, sinCambios: 0, nuevos: [], rubrosNuevos: [], renombrados: [], sinPrecio: 0, ambiguos: [], unidadInvalida: [], conservados: [],
  };
  const actualizar: MaterialDB[] = [];
  const insertar: Omit<MaterialDB, "id">[] = [];
  const vistos = new Set<string>();
  const porId = new Map(db.map((m) => [m.id, m]));

  // ---------- Rubros ----------
  const rubros = [...(rubrosDB ?? [])];
  const buscarRubro = (r: MaterialExcel["rubro"]) =>
    r ? rubros.find((x) => x.prefijo === (r.prefijo ?? r.nombre.toUpperCase()) || (!r.prefijo && claveTexto(x.nombre) === claveTexto(r.nombre))) : undefined;
  const faltan = new Map<string, Omit<RubroMaterial, "id">>();
  for (const { rubro: r } of leido.materiales)
    if (r?.prefijo && !buscarRubro(r)) faltan.set(r.prefijo, { prefijo: r.prefijo, nombre: r.nombre, orden: Number(r.prefijo) || 50 });
  resumen.rubrosNuevos = [...faltan.values()].map((r) => `${r.prefijo} - ${r.nombre}`);
  if (aplicar && faltan.size) {
    const { data, error } = await supabase.from("pres_rubros_materiales").insert([...faltan.values()]).select("id, prefijo, nombre, orden").returns<RubroMaterial[]>();
    if (error) throw new Error(error.message);
    rubros.push(...(data ?? []));
  }
  const rubroDe = (m: MaterialExcel) => buscarRubro(m.rubro)?.id ?? null;
  const prefijoDe = new Map(rubros.map((r) => [r.id, r.prefijo]));
  /** El código del Excel vale si no tiene rubro o si empieza con el de su rubro. */
  const codigoValido = (codigo: string | null, rubro_id: string | null) =>
    !!codigo && (!rubro_id || new RegExp(`^${prefijoDe.get(rubro_id)}-\\d{1,6}$`).test(codigo));

  const clave = (nombre: string, unidad: string) => `${claveTexto(nombre)}|${unidad.toUpperCase()}`;
  const enExcel = new Set(leido.materiales.map((m) => clave(m.nombre, m.unidad ?? "U")));
  const codigosUsados = new Set<string>();
  const conservaCodigo = new Set<string>();

  for (const m of leido.materiales) {
    if (m.precio == null) resumen.sinPrecio++;
    // Mismo código, nombre parecido y el nombre anterior ya no está en el Excel: es el mismo material renombrado
    const conCodigo = m.codigo
      ? db.filter(
          (x) =>
            x.codigo === m.codigo && (!m.unidad || x.unidad.toUpperCase() === m.unidad) &&
            !enExcel.has(clave(x.nombre, x.unidad)) && parecido(x.nombre, m.nombre) >= 0.3,
        )
      : [];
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
      const rubroExcel = rubroDe(m);
      const otroRubro = !!rubroExcel && rubroExcel !== existe.rubro_id && rubroExcel === existe.rubro_excel_id;
      const rubro_id = otroRubro ? existe.rubro_id : (rubroExcel ?? existe.rubro_id);
      const codigo = !otroRubro && codigoValido(m.codigo, rubro_id) && !codigosUsados.has(m.codigo!) ? m.codigo : existe.codigo;
      if (otroRubro) conservaCodigo.add(existe.id);
      else if (codigo) codigosUsados.add(codigo);
      if (otroRubro || (anterior && existe.unidad.toUpperCase() !== m.unidad)) resumen.conservados.push(existe.nombre);
      const nuevo: MaterialDB = {
        ...existe,
        nombre: porCodigo ? m.nombre : existe.nombre,
        precio: m.precio == null ? existe.precio : factor === 1 ? m.precio : Math.round((m.precio / factor) * 100) / 100,
        codigo,
        proveedor: m.proveedor ?? existe.proveedor,
        presentacion: m.presentacion ?? existe.presentacion,
        fecha_precio: m.precio == null ? existe.fecha_precio : (m.fecha_precio ?? existe.fecha_precio),
        observaciones: m.observaciones ?? existe.observaciones,
        rubro_id,
        // El Excel ya trae el rubro de la app, u otro distinto: no hay nada más que recordar
        ...(existe.rubro_excel_id && rubroExcel && !otroRubro ? { rubro_excel_id: null } : {}),
      };
      if (porCodigo) resumen.renombrados.push(`${existe.nombre} → ${m.nombre}`);
      if (
        porCodigo ||
        Number(nuevo.precio ?? -1) !== Number(existe.precio ?? -1) ||
        nuevo.codigo !== existe.codigo ||
        nuevo.proveedor !== existe.proveedor ||
        nuevo.presentacion !== existe.presentacion ||
        nuevo.fecha_precio !== existe.fecha_precio ||
        nuevo.observaciones !== existe.observaciones ||
        nuevo.rubro_id !== existe.rubro_id ||
        nuevo.rubro_excel_id !== existe.rubro_excel_id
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
      const k = clave(m.nombre, unidad);
      if (vistos.has(k)) continue;
      vistos.add(k);
      const rubro_id = rubroDe(m) ?? rubroSugerido(m.nombre, rubros, db);
      const codigo = codigoValido(m.codigo, rubro_id) && !codigosUsados.has(m.codigo!) ? m.codigo : null;
      if (codigo) codigosUsados.add(codigo);
      resumen.nuevos.push(m.nombre);
      insertar.push({
        nombre: m.nombre, unidad, precio: m.precio, codigo, proveedor: m.proveedor, rubro_id,
        presentacion: m.presentacion, fecha_precio: m.fecha_precio, observaciones: m.observaciones,
      });
    }
  }

  if (aplicar) {
    // Los que no traen código van al final, para numerarlos después de los que sí
    insertar.sort((a, b) => Number(!a.codigo) - Number(!b.codigo));
    const ahora = new Date().toISOString();
    for (let i = 0; i < actualizar.length; i += 500) {
      const { error } = await supabase.from("pres_materiales").upsert(actualizar.slice(i, i + 500).map((m) => ({ ...m, updated_at: ahora })));
      if (error) throw new Error(error.message);
    }
    for (let i = 0; i < insertar.length; i += 500) {
      const { error } = await supabase.from("pres_materiales").insert(insertar.slice(i, i + 500));
      if (error) throw new Error(error.message);
    }
    // Materiales que no están en el Excel, o que cambiaron de rubro en la app, y tenían un código que ahora es de otro: reciben uno nuevo
    for (const m of db.filter((x) => (!vistos.has(x.id) || conservaCodigo.has(x.id)) && x.codigo && x.rubro_id && codigosUsados.has(x.codigo))) {
      const { error } = await supabase.rpc("pres_recodificar_material", { p_id: m.id });
      if (error) throw new Error(error.message);
    }
  }
  return resumen;
}
