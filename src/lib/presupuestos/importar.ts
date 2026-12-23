import type { SupabaseClient } from "@supabase/supabase-js";
import { buscadorDeMateriales } from "./alias";
import { claveTexto, type PlanillaExcel } from "./excel";
import { unidadInvalida } from "./rubrosMateriales";

export interface ResumenImportacion {
  rubros: number;
  rubrosNuevos: string[];
  tareas: number;
  tareasNuevas: number;
  tareasModificadas: number;
  preciosCambiados: number;
  tareasSinPrecio: number;
  /** Tareas que toman el precio de materiales del preciario. */
  tareasDelPreciario: number;
  tareasQueSalen: string[];
  consumos: number;
  consumosSinTarea: string[];
  materialesNuevos: number;
  avisos: string[];
}

export interface OpcionesImportacion {
  actualizarPrecios: boolean;
  reemplazarConsumos: boolean;
}

interface RubroDB { id: string; codigo: string; nombre: string; orden: number; activo: boolean }
interface TareaDB {
  id: string;
  rubro_id: string;
  subtitulo: string | null;
  nombre: string;
  unidad: string;
  precio_material: number;
  precio_mano_obra: number;
  orden: number;
  activa: boolean;
  /** Lo que decía el Excel antes de cambiarlo desde la app (migración 023). */
  rubro_excel_id?: string | null;
  unidad_excel?: string | null;
  /** Su precio de materiales sale del preciario (migración 027). */
  material_del_preciario?: boolean;
}

/** Lee todas las filas de una tabla en páginas de 1000 (límite de Supabase). */
async function todas<T>(supabase: SupabaseClient, tabla: string, columnas: string): Promise<T[]> {
  const out: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from(tabla).select(columnas).range(desde, desde + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

async function enTandas<T>(filas: T[], fn: (tanda: T[]) => PromiseLike<{ error: { message: string } | null }>) {
  for (let i = 0; i < filas.length; i += 500) {
    const { error } = await fn(filas.slice(i, i + 500));
    if (error) throw new Error(error.message);
  }
}

const igual = (a: number | null | undefined, b: number | null | undefined) => Math.abs(Number(a ?? 0) - Number(b ?? 0)) < 0.005;

/**
 * Compara el Excel con lo que hay en la base y, si `aplicar` es true, guarda los cambios.
 * Las tareas y rubros que ya no están en el Excel no se borran (pueden estar en presupuestos guardados):
 * se desactivan y dejan de aparecer para armar presupuestos.
 * El rubro o la unidad que se cambió desde la app se mantiene mientras el Excel siga trayendo el dato anterior;
 * si el Excel trae otro distinto, manda el Excel.
 */
export async function importarPlanilla(
  supabase: SupabaseClient,
  planilla: PlanillaExcel,
  opciones: OpcionesImportacion,
  aplicar: boolean,
): Promise<ResumenImportacion> {
  const [rubrosDB, tareasDB, materialesDB, { data: unidadesDB }] = await Promise.all([
    todas<RubroDB>(supabase, "pres_rubros", "id, codigo, nombre, orden, activo"),
    todas<TareaDB>(supabase, "pres_tareas", "*"),
    todas<{ id: string; nombre: string; unidad: string }>(supabase, "pres_materiales", "id, nombre, unidad"),
    supabase.from("pres_tareas_unidades").select("tarea_id, unidad, factor"),
  ]);

  const resumen: ResumenImportacion = {
    rubros: planilla.rubros.length,
    rubrosNuevos: [],
    tareas: 0,
    tareasNuevas: 0,
    tareasModificadas: 0,
    preciosCambiados: 0,
    tareasSinPrecio: 0,
    tareasDelPreciario: 0,
    tareasQueSalen: [],
    consumos: planilla.consumos.length,
    consumosSinTarea: [],
    materialesNuevos: 0,
    avisos: [...planilla.avisos],
  };

  // ---------- Rubros ----------
  const rubroPorNombre = new Map(rubrosDB.map((r) => [claveTexto(r.nombre), r]));
  const idRubro = new Map<string, string>(); // clave nombre Excel -> id
  const rubrosInsertar: Omit<RubroDB, "id">[] = [];
  const rubrosActualizar: RubroDB[] = [];
  planilla.rubros.forEach((r, i) => {
    const existe = rubroPorNombre.get(claveTexto(r.nombre));
    if (existe) {
      idRubro.set(claveTexto(r.nombre), existe.id);
      if (existe.codigo !== r.codigo || existe.orden !== i || !existe.activo || existe.nombre !== r.nombre)
        rubrosActualizar.push({ ...existe, codigo: r.codigo, nombre: r.nombre, orden: i, activo: true });
    } else {
      resumen.rubrosNuevos.push(`${r.codigo} - ${r.nombre}`);
      rubrosInsertar.push({ codigo: r.codigo, nombre: r.nombre, orden: i, activo: true });
    }
  });
  const enExcel = new Set(planilla.rubros.map((r) => claveTexto(r.nombre)));

  // Tareas que se pasaron de rubro desde la app y el Excel todavía trae en el anterior
  const filasExcel = new Set(planilla.rubros.flatMap((r) => r.tareas.map((t) => `${idRubro.get(claveTexto(r.nombre))}|${claveTexto(t.nombre)}`)));
  const movidas = new Map(
    tareasDB
      .filter((t) => t.rubro_excel_id && !filasExcel.has(`${t.rubro_id}|${claveTexto(t.nombre)}`))
      .map((t) => [`${t.rubro_excel_id}|${claveTexto(t.nombre)}`, t]),
  );
  const rubrosConMovidas = new Set([...movidas].filter(([k]) => filasExcel.has(k)).map(([, t]) => t.rubro_id));
  const rubrosQueSalen = rubrosDB.filter((r) => r.activo && !enExcel.has(claveTexto(r.nombre)) && !rubrosConMovidas.has(r.id));

  if (aplicar) {
    if (rubrosInsertar.length) {
      const { data, error } = await supabase.from("pres_rubros").insert(rubrosInsertar).select("id, nombre");
      if (error) throw new Error(error.message);
      data?.forEach((r) => idRubro.set(claveTexto(r.nombre), r.id));
    }
    await enTandas(rubrosActualizar, (t) => supabase.from("pres_rubros").upsert(t));
    if (rubrosQueSalen.length)
      await enTandas(rubrosQueSalen.map((r) => r.id), (t) => supabase.from("pres_rubros").update({ activo: false }).in("id", t));
  }

  // ---------- Tareas ----------
  const tareaPorClave = new Map(tareasDB.map((t) => [`${t.rubro_id}|${claveTexto(t.nombre)}`, t]));
  const vistas = new Set<string>();
  const factorDe = new Map((unidadesDB ?? []).map((u) => [`${u.tarea_id}|${u.unidad.toUpperCase()}`, Number(u.factor)]));
  const factorTarea = new Map<string, number>(); // tareas con otra unidad que en el Excel: 1 del Excel = factor de la app
  const conservadas: string[] = [];
  const unidadDelExcel: string[] = []; // el Excel les cambia la unidad: las equivalencias anteriores ya no valen
  const tareasInsertar: Omit<TareaDB, "id">[] = [];
  const tareasActualizar: TareaDB[] = [];
  // Para ubicar las tareas de los consumos: código de rubro + nombre, o solo nombre si es único
  const idTareaPorRubro = new Map<string, string>();
  const idTareaPorNombre = new Map<string, string | null>();
  const pendientes: { claveRubro: string; tarea: (typeof planilla.rubros)[number]["tareas"][number]; orden: number; codigo: string }[] = [];

  for (const r of planilla.rubros) {
    const rid = idRubro.get(claveTexto(r.nombre));
    r.tareas.forEach((t, orden) => {
      resumen.tareas++;
      if (t.precio_material == null && t.precio_mano_obra == null) resumen.tareasSinPrecio++;
      const clave = `${rid}|${claveTexto(t.nombre)}`;
      const existe = rid ? (tareaPorClave.get(clave) ?? movidas.get(clave)) : undefined;
      if (existe) {
        vistas.add(existe.id);
        const otroRubro = existe.rubro_id !== rid;
        const otraUnidad = existe.unidad !== t.unidad && existe.unidad_excel === t.unidad;
        const factor = otraUnidad ? (factorDe.get(`${existe.id}|${t.unidad}`) ?? 1) : 1;
        const convertir = (p: number | null) => (p == null || factor === 1 ? p : Math.round((p / factor) * 100) / 100);
        if (factor !== 1) factorTarea.set(existe.id, factor);
        if (otroRubro || otraUnidad) conservadas.push(t.nombre);
        const unidad = otraUnidad ? existe.unidad : t.unidad;
        if (unidad !== existe.unidad) unidadDelExcel.push(existe.id);
        const subtitulo = otroRubro ? existe.subtitulo : t.subtitulo;
        const lugar = otroRubro ? existe.orden : orden;
        // Cuando el Excel ya trae el cambio (u otro distinto) no hay nada más que recordar
        const olvidar = {
          ...(existe.rubro_excel_id && !otroRubro ? { rubro_excel_id: null } : {}),
          ...(existe.unidad_excel && !otraUnidad ? { unidad_excel: null } : {}),
        };
        // El Excel suma los materiales con IVA y la app sin IVA: en las tareas del preciario puede haber centavos de diferencia
        const delExcel = convertir(t.precio_material);
        const soloRedondeo = !!existe.material_del_preciario && t.material_con_formula && delExcel != null &&
          Math.abs(delExcel - existe.precio_material) <= Math.max(1, existe.precio_material * 0.005);
        const precios = opciones.actualizarPrecios
          ? {
              precio_material: soloRedondeo ? existe.precio_material : (convertir(t.precio_material) ?? existe.precio_material),
              precio_mano_obra: convertir(t.precio_mano_obra) ?? existe.precio_mano_obra,
            }
          : { precio_material: existe.precio_material, precio_mano_obra: existe.precio_mano_obra };
        const cambiaPrecio =
          !igual(precios.precio_material, existe.precio_material) || !igual(precios.precio_mano_obra, existe.precio_mano_obra);
        const cambiaOtro =
          existe.nombre !== t.nombre || existe.unidad !== unidad || (existe.subtitulo ?? null) !== (subtitulo ?? null) ||
          existe.orden !== lugar || !existe.activa;
        if (cambiaPrecio) resumen.preciosCambiados++;
        if (cambiaPrecio || cambiaOtro || Object.keys(olvidar).length) {
          if (cambiaOtro) resumen.tareasModificadas++;
          tareasActualizar.push({ ...existe, ...precios, nombre: t.nombre, unidad, subtitulo, orden: lugar, activa: true, ...olvidar });
        }
        registrar(r.codigo, t.nombre, existe.id);
      } else {
        resumen.tareasNuevas++;
        pendientes.push({ claveRubro: claveTexto(r.nombre), tarea: t, orden, codigo: r.codigo });
      }
    });
  }
  function registrar(codigo: string, nombre: string, id: string) {
    idTareaPorRubro.set(`${codigo}|${claveTexto(nombre)}`, id);
    const k = claveTexto(nombre);
    idTareaPorNombre.set(k, idTareaPorNombre.has(k) ? null : id);
  }
  const tareasQueSalen = tareasDB.filter((t) => t.activa && !vistas.has(t.id));
  resumen.tareasQueSalen = tareasQueSalen.map((t) => t.nombre);
  if (conservadas.length)
    resumen.avisos.push(
      `${conservadas.length} ${conservadas.length === 1 ? "tarea mantiene" : "tareas mantienen"} el rubro o la unidad que cambiaste en la app (el Excel trae el dato anterior): ${conservadas.slice(0, 10).join("; ")}${conservadas.length > 10 ? "…" : ""}.`,
    );

  if (aplicar) {
    // Mientras se importa valen los precios del Excel; el vínculo con el preciario se rehace al final
    if (opciones.actualizarPrecios && tareasDB.some((t) => t.material_del_preciario)) {
      const { error } = await supabase.from("pres_tareas").update({ material_del_preciario: false }).eq("material_del_preciario", true);
      if (error) throw new Error(error.message);
      tareasActualizar.forEach((t) => (t.material_del_preciario = false));
    }
    for (const p of pendientes) {
      tareasInsertar.push({
        rubro_id: idRubro.get(p.claveRubro)!,
        subtitulo: p.tarea.subtitulo,
        nombre: p.tarea.nombre,
        unidad: p.tarea.unidad,
        precio_material: p.tarea.precio_material ?? 0,
        precio_mano_obra: p.tarea.precio_mano_obra ?? 0,
        orden: p.orden,
        activa: true,
      });
    }
    for (let i = 0; i < tareasInsertar.length; i += 500) {
      const { data, error } = await supabase
        .from("pres_tareas")
        .insert(tareasInsertar.slice(i, i + 500))
        .select("id, nombre, rubro_id");
      if (error) throw new Error(error.message);
      for (const t of data ?? []) {
        const r = planilla.rubros.find((x) => idRubro.get(claveTexto(x.nombre)) === t.rubro_id);
        if (r) registrar(r.codigo, t.nombre, t.id);
      }
    }
    await enTandas(
      tareasActualizar.map((t) => ({ ...t, updated_at: new Date().toISOString() })),
      (t) => supabase.from("pres_tareas").upsert(t),
    );
    if (unidadDelExcel.length && unidadesDB)
      await enTandas(unidadDelExcel, (t) => supabase.from("pres_tareas_unidades").delete().in("tarea_id", t));
    if (tareasQueSalen.length)
      await enTandas(tareasQueSalen.map((t) => t.id), (t) => supabase.from("pres_tareas").update({ activa: false }).in("id", t));
  } else {
    // En la vista previa las tareas nuevas todavía no tienen id: se marcan para que los consumos las encuentren
    for (const p of pendientes) registrar(p.codigo, p.tarea.nombre, `nueva:${p.claveRubro}|${claveTexto(p.tarea.nombre)}`);
  }

  // Tareas que toman el material del preciario: las que tienen fórmula en el Excel. El que descarga la app no trae
  // fórmulas: siguen vinculadas las que ya lo estaban, si el precio del Excel sigue siendo el del preciario.
  const conFormulas = planilla.rubros.some((r) => r.tareas.some((t) => t.material_con_formula));
  const vinculadasAntes = new Set(tareasDB.filter((t) => t.material_del_preciario).map((t) => t.id));
  const delPreciario = planilla.rubros.flatMap((r) =>
    r.tareas.flatMap((t) => {
      const id = idTareaPorRubro.get(`${r.codigo}|${claveTexto(t.nombre)}`);
      return id && (conFormulas ? t.material_con_formula : vinculadasAntes.has(id)) ? [id] : [];
    }),
  );
  resumen.tareasDelPreciario = opciones.actualizarPrecios ? delPreciario.length : vinculadasAntes.size;

  // ---------- Consumos ----------
  if (opciones.reemplazarConsumos && planilla.consumos.length) {
    const buscar = await buscadorDeMateriales(supabase);
    const matPorClave = new Map(materialesDB.map((m) => [`${claveTexto(m.nombre)}|${m.unidad.toUpperCase()}`, m.id]));
    const factores = new Map<string, number>(); // materiales que cambiaron de unidad al combinarse
    const faltan = new Map<string, { nombre: string; unidad: string; rubro: string }>();
    for (const c of planilla.consumos) {
      const k = `${claveTexto(c.material)}|${c.unidad}`;
      if (matPorClave.has(k)) continue;
      const actual = buscar(c.material, c.unidad); // con el nombre que tenía antes de editarlo o combinarlo
      if (actual) {
        matPorClave.set(k, actual.id);
        factores.set(k, actual.factor);
      } else if (!faltan.has(k)) faltan.set(k, { nombre: c.material, unidad: c.unidad, rubro: c.rubro });
    }
    resumen.materialesNuevos = faltan.size;
    const malaUnidad = [...faltan.values()].filter((m) => unidadInvalida(m.unidad));
    if (malaUnidad.length)
      resumen.avisos.push(`Materiales con una unidad que no corresponde: ${malaUnidad.map((m) => `${m.nombre} (${m.unidad})`).join(", ")}. Corregila en el Preciario.`);

    type Fila = { tarea_id: string; materialKey: string; consumo: number; desperdicio: number; observaciones: string | null; orden: number };
    const filas = new Map<string, Fila>();
    const sinTarea = new Set<string>();
    const repetidos = new Set<string>();
    planilla.consumos.forEach((c, orden) => {
      const id = idTareaPorRubro.get(`${c.rubro}|${claveTexto(c.tarea)}`) ?? idTareaPorNombre.get(claveTexto(c.tarea));
      if (!id) {
        sinTarea.add(c.tarea);
        return;
      }
      const materialKey = `${claveTexto(c.material)}|${c.unidad}`;
      const nueva: Fila = { tarea_id: id, materialKey, consumo: (c.consumo * (factores.get(materialKey) ?? 1)) / (factorTarea.get(id) ?? 1), desperdicio: c.desperdicio, observaciones: c.observaciones, orden };
      const clave = `${id}|${matPorClave.get(materialKey) ?? materialKey}`;
      const previa = filas.get(clave);
      if (previa && previa.materialKey !== materialKey) {
        // Dos nombres del Excel que hoy son un mismo material: se suman sin cambiar el total
        const consumo = previa.consumo + nueva.consumo;
        const total = previa.consumo * (1 + previa.desperdicio) + nueva.consumo * (1 + nueva.desperdicio);
        filas.set(clave, { ...previa, consumo, desperdicio: consumo ? total / consumo - 1 : previa.desperdicio });
      } else {
        if (previa) repetidos.add(`${c.material} en "${c.tarea}"`);
        filas.set(clave, nueva);
      }
    });
    if (repetidos.size) resumen.avisos.push(`Materiales cargados dos veces en la misma tarea (se toma la última fila): ${[...repetidos].join("; ")}.`);
    resumen.consumosSinTarea = [...sinTarea];
    resumen.consumos = filas.size;

    if (aplicar) {
      if (faltan.size) {
        const { data: rubros } = await supabase.from("pres_rubros_materiales").select("id, prefijo");
        // Van al rubro de la primera tarea que los usa
        const nuevos = [...faltan.values()].map(({ rubro, ...m }) => ({ ...m, rubro_id: rubros?.find((r) => r.prefijo === rubro)?.id ?? null }));
        const { data, error } = await supabase.from("pres_materiales").insert(nuevos).select("id, nombre, unidad");
        if (error) throw new Error(error.message);
        data?.forEach((m) => matPorClave.set(`${claveTexto(m.nombre)}|${m.unidad.toUpperCase()}`, m.id));
      }
      const { error } = await supabase.from("pres_consumos").delete().not("id", "is", null);
      if (error) throw new Error(error.message);
      await enTandas(
        [...filas.values()].map(({ materialKey, ...f }) => ({ ...f, material_id: matPorClave.get(materialKey)! })),
        (t) => supabase.from("pres_consumos").insert(t),
      );
    }
  }

  // Al final, con los precios, el preciario y los consumos ya cargados
  if (aplicar && opciones.actualizarPrecios) {
    const { data: distintas, error } = await supabase.rpc("pres_vincular_preciario", { p_tareas: delPreciario });
    if (error && error.code !== "PGRST202") throw new Error(error.message);
    if (error) resumen.avisos.push("Falta ejecutar la migración 027 en Supabase: las tareas no quedaron vinculadas con el preciario.");
    const nombres = (distintas ?? []) as string[];
    resumen.tareasDelPreciario = delPreciario.length - nombres.length;
    if (nombres.length)
      resumen.avisos.push(
        `${nombres.length} ${nombres.length === 1 ? "tarea quedó" : "tareas quedaron"} con precio de materiales propio, porque el del Excel no coincide con el del preciario: ${nombres.slice(0, 10).join("; ")}${nombres.length > 10 ? "…" : ""}.`,
      );
  }

  if (rubrosQueSalen.length) resumen.avisos.push(`Rubros que ya no están en el Excel y se desactivan: ${rubrosQueSalen.map((r) => r.nombre).join(", ")}.`);
  return resumen;
}
