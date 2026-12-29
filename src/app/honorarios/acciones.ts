"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requerirAdmin } from "@/lib/auth";
import { idDeLista, nombreLista, normalizar } from "@/lib/clickup";
import { clienteDe } from "@/lib/clientes";
import { pagosDelMes } from "./_lib/actividad";
import { aCeldas, centavos, columnasDe, diferencias, esPeriodo, FUENTES_IPC, nombreMes, ORDEN_A_MANO, TIPOS_NOVEDAD, type Prorrateo, type TipoNovedad } from "./_lib/calculo";
import { cargarMes, leerColaboradores, leerConfig, leerEstimaciones, leerObras, sin } from "./_lib/datos";
import { exportarMes, BUCKET } from "./_lib/exportar";
import { buscarEstimaciones } from "./_lib/estimaciones";

export type Resultado = { ok: boolean; mensaje: string; avisos?: string[] };

const errorDe = (e: unknown) => (e instanceof Error ? e.message : "error");
const texto = (v: unknown) => String(v ?? "").trim();
const esNumero = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Verifica que sea administrador, corre la acción y actualiza las pantallas. */
async function hacer(f: (db: SupabaseClient) => Promise<string | Resultado>): Promise<Resultado> {
  const { supabase } = await requerirAdmin();
  try {
    const r = await f(supabase);
    revalidatePath("/honorarios", "layout");
    return typeof r === "string" ? { ok: true, mensaje: r } : r;
  } catch (e) {
    return { ok: false, mensaje: errorDe(e) };
  }
}

/** Crea el mes si no existe; tira error si está confirmado. */
async function mesAbierto(db: SupabaseClient, periodo: string) {
  if (!esPeriodo(periodo)) throw new Error("El mes no es válido.");
  sin(await db.from("hon_meses").upsert({ periodo }, { onConflict: "periodo", ignoreDuplicates: true }));
  const mes = sin(await db.from("hon_meses").select("estado").eq("periodo", periodo).single<{ estado: string }>());
  if (mes.estado !== "abierto") throw new Error(`${nombreMes(periodo)} está confirmado: reabrilo desde la planilla para modificarlo.`);
}

// ---------------- 1. Ajuste mensual ----------------

/** `pct` vacío: el primer mes, cuando se cargan los honorarios a mano y no hay nada que ajustar. */
export async function guardarAjuste(periodo: string, pct: number | null, bases: { colaborador_id: string; base: number }[]) {
  return hacer(async (db) => {
    if (pct != null && (!esNumero(pct) || Math.abs(pct) > 1)) throw new Error("El porcentaje de ajuste no es válido.");
    if (bases.some((b) => !esNumero(b.base) || b.base < 0)) throw new Error("Hay un honorario que no es válido.");
    await mesAbierto(db, periodo);
    const [colaboradores, previos] = await Promise.all([
      leerColaboradores(db),
      db.from("hon_honorarios").select("colaborador_id, razon_social, iva").eq("periodo", periodo).returns<{ colaborador_id: string; razon_social: string; iva: boolean }[]>().then(sin),
    ]);
    const filas = bases.flatMap((b) => {
      const c = colaboradores.find((x) => x.id === b.colaborador_id);
      // Lo que ya se eligió en la planilla de este mes se mantiene
      const previo = previos?.find((p) => p.colaborador_id === b.colaborador_id);
      return c ? [{ periodo, colaborador_id: c.id, base: b.base, razon_social: previo?.razon_social ?? c.razon_social, iva: c.iva }] : [];
    });
    if (filas.length) sin(await db.from("hon_honorarios").upsert(filas));
    sin(await db.from("hon_meses").update({ pct }).eq("periodo", periodo));
    return `Honorarios base de ${nombreMes(periodo)} guardados.`;
  });
}

export async function guardarIpcReal(periodo: string, ipc_real: number | null) {
  return hacer(async (db) => {
    if (ipc_real != null && (!esNumero(ipc_real) || Math.abs(ipc_real) > 1)) throw new Error("El IPC no es válido.");
    sin(await db.from("hon_meses").update({ ipc_real }).eq("periodo", periodo));
    return "IPC guardado.";
  });
}

/** Busca en las referencias la estimación del IPC del mes. No toca las que se escribieron a mano. */
export async function traerEstimaciones(periodo: string) {
  return hacer(async (db) => {
    if (!esPeriodo(periodo)) throw new Error("El mes no es válido.");
    const aMano = (await leerEstimaciones(db, periodo)).filter((e) => e.a_mano).map((e) => e.fuente);
    const halladas = (await buscarEstimaciones(periodo)).filter((e) => !aMano.includes(e.fuente));
    if (halladas.length) sin(await db.from("hon_ipc_estimado").upsert(halladas.map((e) => ({ ...e, periodo, a_mano: false, actualizado_at: new Date().toISOString() }))));
    const faltan = FUENTES_IPC.filter((f) => !aMano.includes(f.clave) && !halladas.some((e) => e.fuente === f.clave)).map((f) => f.nombre);
    return {
      ok: true,
      mensaje: halladas.length ? `Se encontraron ${halladas.length} estimaciones. Revisalas antes de usarlas.` : "No se encontró ninguna estimación nueva.",
      avisos: faltan.length ? [`Sin una estimación propia de este mes: ${faltan.join(", ")}.`] : [],
    };
  });
}

/** Estimación escrita a mano; vacía, se borra. */
export async function guardarEstimacion(periodo: string, fuente: string, valor: number | null) {
  return hacer(async (db) => {
    if (!esPeriodo(periodo) || !FUENTES_IPC.some((f) => f.clave === fuente)) throw new Error("La referencia no es válida.");
    if (valor == null) sin(await db.from("hon_ipc_estimado").delete().eq("periodo", periodo).eq("fuente", fuente));
    else {
      if (!esNumero(valor) || Math.abs(valor) > 1) throw new Error("El porcentaje no es válido.");
      sin(await db.from("hon_ipc_estimado").upsert({ periodo, fuente, valor, url: null, detalle: null, a_mano: true, actualizado_at: new Date().toISOString() }));
    }
    return "Estimación guardada.";
  });
}

// ---------------- Configuración ----------------

export async function guardarColaborador(_: Resultado | null, f: FormData) {
  return hacer(async (db) => {
    const id = texto(f.get("id"));
    const nombre = texto(f.get("nombre"));
    if (!nombre) throw new Error("Falta el nombre.");
    const datos = {
      nombre, puesto: texto(f.get("puesto")) || null, razon_social: texto(f.get("razon_social")),
      iva: f.get("iva") === "on", ajusta: f.get("ajusta") === "on", activo: !id || f.get("activo") === "on",
    };
    if (!datos.razon_social) throw new Error("Falta la razón social.");
    const { error } = id
      ? await db.from("hon_colaboradores").update(datos).eq("id", id)
      : await db.from("hon_colaboradores").insert({ ...datos, orden: 0 });
    if (error) throw new Error(error.code === "23505" ? "Ya hay un colaborador con ese nombre." : error.message);
    return `${nombre}: guardado.`;
  });
}

export interface CambioObras { colaborador_id: string; agregar: string[]; quitar: string[] }
async function aplicarObras(db: SupabaseClient, cambios: CambioObras[]) {
  const altas = cambios.flatMap((c) => c.agregar.map((obra_id) => ({ colaborador_id: c.colaborador_id, obra_id })));
  if (altas.length) sin(await db.from("hon_asignaciones").upsert(altas, { ignoreDuplicates: true }));
  await Promise.all(cambios.filter((c) => c.quitar.length).map(async (c) =>
    sin(await db.from("hon_asignaciones").delete().eq("colaborador_id", c.colaborador_id).in("obra_id", c.quitar))));
}

/** Guarda juntas todas las obras que se marcaron o desmarcaron. */
export async function guardarObrasDe(cambios: CambioObras[]) {
  return hacer(async (db) => {
    await aplicarObras(db, cambios);
    return "Obras guardadas.";
  });
}

/** Posición de cada colaborador en la planilla y en los archivos; sin ids, vuelve al orden por puesto. */
export async function ordenar(ids: string[]) {
  return hacer(async (db) => {
    if (!ids.length) sin(await db.from("hon_colaboradores").update({ orden: 0 }).gte("orden", 0));
    else {
      // Los que no están en la planilla de este mes conservan su posición
      const orden = (await leerColaboradores(db)).map((c) => c.id);
      const elegidos = ids.filter((id) => orden.includes(id));
      const final = orden.map((id) => (elegidos.includes(id) ? elegidos[orden.filter((x) => elegidos.includes(x)).indexOf(id)] : id));
      await Promise.all(final.map(async (id, i) => sin(await db.from("hon_colaboradores").update({ orden: ORDEN_A_MANO + i }).eq("id", id))));
    }
    return "Orden guardado.";
  });
}

export async function guardarObra(_: Resultado | null, f: FormData) {
  return hacer(async (db) => {
    const id = texto(f.get("id"));
    const nombre = texto(f.get("nombre"));
    if (!nombre) throw new Error("Falta el nombre de la obra.");
    const datos = {
      nombre, grupo: texto(f.get("grupo")) || null, clickup: texto(f.get("clickup")) || null,
      fija: f.get("fija") === "on", activa: !id || f.get("activa") === "on",
    };
    const { error } = id
      ? await db.from("hon_obras").update(datos).eq("id", id)
      : await db.from("hon_obras").insert({ ...datos, orden: (await leerObras(db)).reduce((a, o) => Math.max(a, o.orden), 0) + 1 });
    if (error) throw new Error(error.code === "23505" ? "Ya hay una obra con ese nombre." : error.message);
    return `${nombre}: guardada.`;
  });
}

export async function guardarConfig(datos: { redondeo: number; valor_dia: number; iva: number; razones: string; lista_clickup: string; campo_pago: string; campo_obra: string; campo_empresa: string }) {
  return hacer(async (db) => {
    const razones = [...new Set(datos.razones.split(",").map((r) => r.trim().toUpperCase()).filter(Boolean))];
    if (!razones.length) throw new Error("Cargá al menos una razón social.");
    if ([datos.redondeo, datos.valor_dia, datos.iva].some((n) => !esNumero(n) || n < 0) || datos.iva > 1) throw new Error("Hay un número que no es válido.");
    const [campo_pago, campo_obra, campo_empresa] = [datos.campo_pago, datos.campo_obra, datos.campo_empresa].map((c) => c.trim());
    if (!campo_pago || !campo_obra || !campo_empresa) throw new Error("Falta el nombre de un campo de ClickUp.");
    const lista_clickup = datos.lista_clickup.trim() ? idDeLista(datos.lista_clickup) : null;
    if (datos.lista_clickup.trim() && !lista_clickup) throw new Error("No se reconoce la lista de ClickUp: pegá su enlace o su ID.");
    const nombre = lista_clickup && (await nombreLista(lista_clickup));
    if (lista_clickup && !nombre) throw new Error("La app no puede ver esa lista de ClickUp. Revisá el ID y que la cuenta de la app tenga acceso.");
    sin(await db.from("hon_config").update({
      redondeo: datos.redondeo, valor_dia: datos.valor_dia, iva: datos.iva, razones,
      lista_clickup, campo_pago, campo_obra, campo_empresa,
    }).eq("id", true));
    return `Configuración guardada.${nombre ? ` Lista de ClickUp: ${nombre}.` : ""}`;
  });
}

// ---------------- 2. Novedades ----------------

export async function guardarNovedad(periodo: string, n: { colaboradores: string[]; tipo: TipoNovedad; fecha: string; cantidad: number; unitario: number; detalle: string }) {
  return hacer(async (db) => {
    if (!n.colaboradores.length) throw new Error("Elegí el colaborador.");
    if (!TIPOS_NOVEDAD.some((t) => t.clave === n.tipo)) throw new Error("Elegí el tipo de novedad.");
    if (!esNumero(n.cantidad) || n.cantidad <= 0 || !esNumero(n.unitario) || n.unitario <= 0) throw new Error("Cargá el importe.");
    await mesAbierto(db, periodo);
    sin(await db.from("hon_novedades").insert(n.colaboradores.map((colaborador_id) => ({
      periodo, colaborador_id, tipo: n.tipo, fecha: /^\d{4}-\d{2}-\d{2}$/.test(n.fecha) ? n.fecha : null,
      cantidad: n.cantidad, unitario: n.unitario, detalle: n.detalle.trim() || null,
    }))));
    return "Novedad agregada.";
  });
}

export async function borrarNovedad(id: string) {
  return hacer(async (db) => {
    const n = sin(await db.from("hon_novedades").select("periodo").eq("id", id).maybeSingle<{ periodo: string }>());
    if (!n) return "La novedad ya no estaba.";
    await mesAbierto(db, n.periodo);
    sin(await db.from("hon_novedades").delete().eq("id", id));
    return "Novedad borrada.";
  });
}

/** Los viáticos suelen repetirse: los copia del último mes que tenga, solo para quienes todavía no lo tienen en este. */
export async function copiarViaticos(periodo: string) {
  return hacer(async (db) => {
    await mesAbierto(db, periodo);
    const viaticos = () => db.from("hon_novedades").select("periodo, colaborador_id, cantidad, unitario").eq("tipo", "viatico");
    type Fila = { periodo: string; colaborador_id: string; cantidad: number; unitario: number };
    const ultimo = sin(await viaticos().lt("periodo", periodo).order("periodo", { ascending: false }).limit(1).returns<Fila[]>())?.[0]?.periodo;
    if (!ultimo) throw new Error("No hay viáticos en los meses anteriores.");
    const [previos, actuales, activos] = await Promise.all([
      viaticos().eq("periodo", ultimo).returns<Fila[]>().then(sin),
      viaticos().eq("periodo", periodo).returns<Fila[]>().then(sin),
      leerColaboradores(db),
    ]);
    const nuevos = (previos ?? []).filter((v) => activos.find((c) => c.id === v.colaborador_id)?.activo && !actuales?.some((a) => a.colaborador_id === v.colaborador_id));
    if (!nuevos.length) return `No falta ningún viático de ${nombreMes(ultimo)}.`;
    sin(await db.from("hon_novedades").insert(nuevos.map((v) => ({ ...v, periodo, tipo: "viatico" }))));
    return `${nuevos.length} viáticos copiados de ${nombreMes(ultimo)}.`;
  });
}

// ---------------- 3. Planilla ----------------

/** Lee los pagos del mes en el Integrador de costos. Las obras que no estaban cargadas se agregan solas. */
export async function traerActividad(periodo: string) {
  return hacer(async (db) => {
    await mesAbierto(db, periodo);
    const { obras: leidas, avisos } = await pagosDelMes(await leerConfig(db), periodo);
    let propias = await leerObras(db);
    const buscar = (nombre: string) =>
      propias.find((o) => o.clickup && normalizar(o.clickup) === normalizar(nombre)) ?? propias.find((o) => normalizar(o.nombre) === normalizar(nombre));
    const nuevas = leidas.filter((o) => !buscar(o.nombre));
    if (nuevas.length) {
      let orden = propias.reduce((a, o) => Math.max(a, o.orden), 0);
      sin(await db.from("hon_obras").insert(nuevas.map((o) => ({ nombre: o.nombre, clickup: o.nombre, grupo: clienteDe(o.nombre), orden: ++orden }))));
      propias = await leerObras(db);
    }
    // Dos nombres de ClickUp pueden ser la misma obra de la planilla
    const filas = new Map<string, { cantidad: number; monto: number; detalle: Record<string, number> }>();
    for (const { nombre, cantidad, monto, detalle } of leidas) {
      const o = buscar(nombre)!;
      const f = filas.get(o.id) ?? { cantidad: 0, monto: 0, detalle: {} };
      for (const [empresa, n] of Object.entries(detalle)) f.detalle[empresa] = centavos((f.detalle[empresa] ?? 0) + n);
      filas.set(o.id, { cantidad: f.cantidad + cantidad, monto: centavos(f.monto + monto), detalle: f.detalle });
    }
    const inactivas = propias.filter((o) => !o.activa && filas.has(o.id));
    if (inactivas.length) avisos.push(`Tuvieron pagos pero están marcadas como inactivas, así que no se muestran: ${inactivas.map((o) => o.nombre).join(", ")}.`);
    sin(await db.from("hon_actividad").delete().eq("periodo", periodo));
    if (filas.size) sin(await db.from("hon_actividad").insert([...filas].map(([obra_id, f]) => ({ periodo, obra_id, ...f }))));
    if (!filas.size) return { ok: true, mensaje: `No hay pagos de ${nombreMes(periodo).toLowerCase()} en ClickUp.`, avisos };
    const agregadas = nuevas.length ? ` Se agregaron ${nuevas.length} que no estaban: falta marcar quién las maneja.` : "";
    return { ok: true, mensaje: `${filas.size} obras con pagos en ${nombreMes(periodo).toLowerCase()}.${agregadas}`, avisos };
  });
}

export async function guardarPlanilla(periodo: string, filas: Prorrateo[], razones: Record<string, string>, obras: CambioObras[] = []) {
  return hacer(async (db) => {
    if (!esPeriodo(periodo)) throw new Error("El mes no es válido.");
    if (filas.some((f) => !esNumero(f.importe) || f.importe < 0)) throw new Error("Hay un importe que no es válido.");
    const validas = (await leerConfig(db)).razones;
    const actuales = Object.fromEntries((await cargarMes(db, periodo)).personas.map((p) => [p.colaborador.id, p.honorario.razon_social]));
    if (Object.entries(razones).some(([id, r]) => !validas.includes(r) && actuales[id] !== r)) throw new Error("La razón social no es válida.");
    await aplicarObras(db, obras);
    sin(await db.rpc("hon_guardar_planilla", { p_periodo: periodo, p_filas: filas, p_razones: razones }));
    return "Planilla guardada.";
  });
}

export async function confirmarMes(periodo: string) {
  return hacer(async (db) => {
    const d = await cargarMes(db, periodo);
    if (!d.personas.length) throw new Error("Este mes todavía no tiene honorarios cargados.");
    const faltan = diferencias(columnasDe(d.personas), aCeldas(d.prorrateo));
    if (faltan.length) throw new Error(`No cierra el reparto de: ${faltan.map((f) => f.columna.nombre).join(", ")}.`);
    sin(await db.from("hon_meses").update({ estado: "confirmado", confirmado_at: new Date().toISOString() }).eq("periodo", periodo));
    return `${nombreMes(periodo)} confirmado. Ya podés exportar.`;
  });
}

export async function reabrirMes(periodo: string) {
  return hacer(async (db) => {
    sin(await db.from("hon_meses").update({ estado: "abierto", confirmado_at: null }).eq("periodo", periodo));
    return `${nombreMes(periodo)} se puede modificar otra vez.`;
  });
}

// ---------------- 4. Documentos ----------------

/** Arma los archivos y los deja en Documentos. `quienes`: "planilla" o ids de colaboradores. */
export async function exportar(periodo: string, formato: "pdf" | "xlsx", quienes: "planilla" | string[]) {
  return hacer(async (db) => {
    const n = await exportarMes(db, periodo, formato, quienes);
    return `${n === 1 ? "Archivo guardado" : `${n} archivos guardados`} en Documentos.`;
  });
}

export async function borrarDocumento(id: string) {
  return hacer(async (db) => {
    const d = sin(await db.from("hon_documentos").select("ruta").eq("id", id).maybeSingle<{ ruta: string }>());
    if (d) {
      const { error } = await db.storage.from(BUCKET).remove([d.ruta]);
      if (error) throw new Error(error.message);
      sin(await db.from("hon_documentos").delete().eq("id", id));
    }
    return "Archivo borrado.";
  });
}
