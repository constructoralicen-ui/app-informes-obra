"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requerirAdmin } from "@/lib/auth";
import { idDeLista, nombreLista, normalizar } from "@/lib/clickup";
import { clienteDe } from "@/lib/clientes";
import { obrasDeClickUp, pagosDelMes, pesos } from "./_lib/actividad";
import { aCeldas, centavos, columnasDe, diferencias, esPeriodo, FUENTES_IPC, nombreMes, ORDEN_A_MANO, TIPOS_NOVEDAD, type Novedad, type ObraHon, type Prorrateo } from "./_lib/calculo";
import { cargarMes, leerColaboradores, leerConfig, leerEstimaciones, leerObras, sin } from "./_lib/datos";
import { exportarMes, BUCKET, MIME } from "./_lib/exportar";
import { buscarEstimaciones } from "./_lib/estimaciones";
import { enviarMail } from "./_lib/mail";

export type Resultado = { ok: boolean; mensaje: string; avisos?: string[] };

const errorDe = (e: unknown) => (e instanceof Error ? e.message : "error");
const texto = (v: unknown) => String(v ?? "").trim();
const esNumero = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Guarda con los campos de la migración 039; si todavía no se ejecutó y no se usan, guarda el resto. */
async function sinLa039<T extends { error: { code: string; message: string } | null }>(guardar: (x: object) => PromiseLike<T>, nuevos: Record<string, unknown>) {
  const r = await guardar(nuevos);
  if (r.error?.code !== "PGRST204") return r;
  if (Object.values(nuevos).some(Boolean)) throw new Error("No se guardó: falta ejecutar 039_honorarios_oficina_e_iva.sql en Supabase.");
  return guardar({});
}

const FALTA_038 = "No se guardó: falta ejecutar 038_honorarios_domingos_y_km.sql en Supabase.";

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
    type Previo = { colaborador_id: string; razon_social: string };
    const [colaboradores, config, anteriores, previos] = await Promise.all([
      leerColaboradores(db),
      leerConfig(db),
      db.from("hon_honorarios").select("colaborador_id, razon_social").lt("periodo", periodo).order("periodo", { ascending: false }).limit(500).returns<Previo[]>().then(sin),
      db.from("hon_honorarios").select("colaborador_id, razon_social").eq("periodo", periodo).returns<Previo[]>().then(sin),
    ]);
    const filas = bases.flatMap((b) => {
      const c = colaboradores.find((x) => x.id === b.colaborador_id);
      // A quién factura se elige cada mes en la planilla: se mantiene lo elegido y, si es un mes nuevo, arranca con lo del anterior
      const suya = (p: Previo) => p.colaborador_id === b.colaborador_id;
      const razon_social = (previos?.find(suya) ?? anteriores?.find(suya))?.razon_social ?? config.razones[0];
      return c ? [{ periodo, colaborador_id: c.id, base: b.base, razon_social, iva: c.iva }] : [];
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
      nombre, puesto: texto(f.get("puesto")) || null,
      iva: f.get("iva") === "on", ajusta: f.get("ajusta") === "on", activo: !id || f.get("activo") === "on",
    };
    const pct = texto(f.get("pct_oficina")).replace("%", "").replace(",", ".");
    if (pct && !(Number(pct) >= 0 && Number(pct) <= 100)) throw new Error("El porcentaje de la oficina no es válido.");
    const guardarlo = (x: object) => id ? db.from("hon_colaboradores").update(x).eq("id", id) : db.from("hon_colaboradores").insert({ ...x, orden: 0 });
    const { error } = await sinLa039((x) => guardarlo({ ...datos, ...x }), { pct_oficina: pct ? Number(pct) / 100 : null });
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

/** Posición de cada colaborador en todas las pantallas y en los archivos; sin ids, vuelve al orden por puesto. */
export async function ordenar(ids: string[]) {
  return hacer(async (db) => {
    if (!ids.length) sin(await db.from("hon_colaboradores").update({ orden: 0 }).gte("orden", 0));
    else {
      await Promise.all(ids.map(async (id, i) => sin(await db.from("hon_colaboradores").update({ orden: ORDEN_A_MANO + i }).eq("id", id))));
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
    const orden = id ? 0 : (await leerObras(db)).reduce((a, o) => Math.max(a, o.orden), 0) + 1;
    const guardarla = (x: object) => id ? db.from("hon_obras").update(x).eq("id", id) : db.from("hon_obras").insert({ ...x, orden });
    const { error } = await sinLa039((x) => guardarla({ ...datos, ...x }), { iva: f.get("iva") === "on", oficina: f.get("oficina") === "on" });
    if (error) throw new Error(error.code === "23505" ? "Ya hay una obra con ese nombre." : error.message);
    return `${nombre}: guardada.`;
  });
}

export async function guardarConfig(datos: { redondeo: number; valor_dia: number; valor_domingo: number; valor_km: number; iva: number; razones: string; lista_clickup: string; campo_pago: string; campo_obra: string; campo_empresa: string }) {
  return hacer(async (db) => {
    const razones = [...new Set(datos.razones.split(",").map((r) => r.trim().toUpperCase()).filter(Boolean))];
    if (!razones.length) throw new Error("Cargá al menos una razón social.");
    if ([datos.redondeo, datos.valor_dia, datos.valor_domingo, datos.valor_km, datos.iva].some((n) => !esNumero(n) || n < 0) || datos.iva > 1) throw new Error("Hay un número que no es válido.");
    const [campo_pago, campo_obra, campo_empresa] = [datos.campo_pago, datos.campo_obra, datos.campo_empresa].map((c) => c.trim());
    if (!campo_pago || !campo_obra || !campo_empresa) throw new Error("Falta el nombre de un campo de ClickUp.");
    const lista_clickup = datos.lista_clickup.trim() ? idDeLista(datos.lista_clickup) : null;
    if (datos.lista_clickup.trim() && !lista_clickup) throw new Error("No se reconoce la lista de ClickUp: pegá su enlace o su ID.");
    // Solo si cambió la lista: preguntarle a ClickUp en cada guardado lo hacía lento y, si tardaba en responder, daba error
    const nombre = lista_clickup && lista_clickup !== (await leerConfig(db)).lista_clickup ? await nombreLista(lista_clickup) : "";
    if (nombre === null && lista_clickup) throw new Error("La app no puede ver esa lista de ClickUp. Revisá el ID y que la cuenta de la app tenga acceso.");
    const { error } = await db.from("hon_config").update({
      redondeo: datos.redondeo, valor_dia: datos.valor_dia, valor_domingo: datos.valor_domingo, valor_km: datos.valor_km, iva: datos.iva, razones,
      lista_clickup, campo_pago, campo_obra, campo_empresa,
    }).eq("id", true);
    if (error) throw new Error(error.code === "PGRST204" ? FALTA_038 : error.message);
    return `Configuración guardada.${nombre ? ` Lista de ClickUp: ${nombre}.` : ""}`;
  });
}

// ---------------- 2. Novedades ----------------

export type NovedadEscrita = Pick<Novedad, "id" | "colaborador_id" | "tipo" | "fecha" | "cantidad" | "unitario" | "detalle" | "km">;

/** Guarda la planilla de novedades: lo nuevo y lo cambiado, y borra lo que se sacó. */
export async function guardarNovedades(periodo: string, novedades: NovedadEscrita[], borradas: string[]) {
  return hacer(async (db) => {
    for (const n of novedades) {
      if (!TIPOS_NOVEDAD.some((t) => t.clave === n.tipo)) throw new Error("Hay una novedad que no es válida.");
      if (!esNumero(n.cantidad) || n.cantidad <= 0 || !esNumero(n.unitario) || n.unitario <= 0) throw new Error("Hay una novedad sin cantidad o sin importe.");
      if (n.km != null && (!esNumero(n.km) || n.km < 0)) throw new Error("Hay un viático con km que no son válidos.");
    }
    await mesAbierto(db, periodo);
    if (novedades.length) {
      const filas = novedades.map((n) => ({
        id: n.id, periodo, colaborador_id: n.colaborador_id, tipo: n.tipo, cantidad: n.cantidad, unitario: n.unitario,
        fecha: n.fecha && /^\d{4}-\d{2}-\d{2}$/.test(n.fecha) ? n.fecha : null, detalle: n.detalle?.trim() || null,
      }));
      let { error } = await db.from("hon_novedades").upsert(filas.map((f, i) => ({ ...f, km: novedades[i].km ?? null })));
      // Sin la migración 038 se puede seguir cargando todo lo anterior
      if (error?.code === "PGRST204" && !novedades.some((n) => n.km != null || n.tipo === "domingo")) ({ error } = await db.from("hon_novedades").upsert(filas));
      if (error) throw new Error(error.code === "PGRST204" || error.code === "23514" ? FALTA_038 : error.message);
    }
    if (borradas.length) sin(await db.from("hon_novedades").delete().eq("periodo", periodo).in("id", borradas));
    return "Novedades guardadas.";
  });
}

// ---------------- 3. Planilla ----------------

const buscarObra = (obras: ObraHon[], nombre: string) =>
  obras.find((o) => o.clickup && normalizar(o.clickup) === normalizar(nombre)) ?? obras.find((o) => normalizar(o.nombre) === normalizar(nombre));

/** Agrega las obras de ClickUp que todavía no están. */
async function agregarObras(db: SupabaseClient, nombres: string[]) {
  const propias = await leerObras(db);
  const faltan = nombres.filter((n, i) => !buscarObra(propias, n) && nombres.findIndex((x) => normalizar(x) === normalizar(n)) === i);
  if (!faltan.length) return { propias, nuevas: 0 };
  let orden = propias.reduce((a, o) => Math.max(a, o.orden), 0);
  sin(await db.from("hon_obras").insert(faltan.map((nombre) => ({ nombre, clickup: nombre, grupo: clienteDe(nombre), orden: ++orden }))));
  return { propias: await leerObras(db), nuevas: faltan.length };
}

/** Todas las obras del Integrador de costos, tengan o no pagos, para poder elegirlas. */
export async function traerObras() {
  return hacer(async (db) => {
    const { nuevas } = await agregarObras(db, await obrasDeClickUp(await leerConfig(db)));
    return nuevas ? `Se agregaron ${nuevas} obras de ClickUp.` : "Ya estaban todas las obras de ClickUp.";
  });
}

/** Lee los pagos del mes en el Integrador de costos. Las obras que no estaban cargadas se agregan solas. */
export async function traerActividad(periodo: string) {
  return hacer(async (db) => {
    const [config] = await Promise.all([leerConfig(db), mesAbierto(db, periodo)]);
    const { obras: leidas, avisos } = await pagosDelMes(config, periodo);
    const { propias, nuevas } = await agregarObras(db, leidas.map((o) => o.nombre));
    // Dos nombres de ClickUp pueden ser la misma obra de la planilla
    const filas = new Map<string, { cantidad: number; monto: number; detalle: Record<string, number> }>();
    for (const { nombre, cantidad, monto, detalle } of leidas) {
      const o = buscarObra(propias, nombre)!;
      const f = filas.get(o.id) ?? { cantidad: 0, monto: 0, detalle: {} };
      for (const [empresa, n] of Object.entries(detalle)) f.detalle[empresa] = centavos((f.detalle[empresa] ?? 0) + n);
      filas.set(o.id, { cantidad: f.cantidad + cantidad, monto: centavos(f.monto + monto), detalle: f.detalle });
    }
    const inactivas = propias.filter((o) => !o.activa && filas.has(o.id));
    if (inactivas.length) avisos.push(`Tuvieron pagos pero están marcadas como inactivas, así que no se muestran: ${inactivas.map((o) => o.nombre).join(", ")}.`);
    sin(await db.from("hon_actividad").delete().eq("periodo", periodo));
    if (filas.size) sin(await db.from("hon_actividad").insert([...filas].map(([obra_id, f]) => ({ periodo, obra_id, ...f }))));
    if (!filas.size) return { ok: true, mensaje: `No hay pagos de ${nombreMes(periodo).toLowerCase()} en ClickUp.`, avisos };
    const agregadas = nuevas ? ` Se agregaron ${nuevas} que no estaban: falta marcar quién las maneja.` : "";
    return { ok: true, mensaje: `${filas.size} obras con pagos en ${nombreMes(periodo).toLowerCase()}, por ${pesos(leidas.reduce((a, o) => a + o.monto, 0))} en total.${agregadas}`, avisos };
  });
}

/** `delMes`: obras agregadas o quitadas a mano en la planilla de este mes. */
export async function guardarPlanilla(periodo: string, { filas, razones, obras, delMes }: {
  filas: Prorrateo[]; razones: Record<string, string>; obras: CambioObras[]; delMes: { agregadas: string[]; quitadas: string[] };
}) {
  return hacer(async (db) => {
    if (!esPeriodo(periodo)) throw new Error("El mes no es válido.");
    if (filas.some((f) => !esNumero(f.importe) || f.importe < 0)) throw new Error("Hay un importe que no es válido.");
    const actual = await cargarMes(db, periodo);
    const validas = actual.config.razones;
    const actuales = Object.fromEntries(actual.personas.map((p) => [p.colaborador.id, p.honorario.razon_social]));
    if (Object.entries(razones).some(([id, r]) => !validas.includes(r) && actuales[id] !== r)) throw new Error("La razón social no es válida.");
    await aplicarObras(db, obras);
    sin(await db.rpc("hon_guardar_planilla", { p_periodo: periodo, p_filas: filas, p_razones: razones }));
    const igual = (a: string[], b: string[] = []) => a.length === b.length && a.every((x) => b.includes(x));
    if (!igual(delMes.agregadas, actual.mes?.obras_agregadas) || !igual(delMes.quitadas, actual.mes?.obras_quitadas)) {
      const { error } = await db.from("hon_meses").update({ obras_agregadas: delMes.agregadas, obras_quitadas: delMes.quitadas }).eq("periodo", periodo);
      if (error?.code === "PGRST204") throw new Error("Los importes se guardaron, pero para recordar las obras agregadas o quitadas falta ejecutar 037_honorarios_obras_del_mes.sql en Supabase.");
      if (error) throw new Error(error.message);
    }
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

/** Manda el archivo adjunto desde la casilla de la app. */
export async function enviarDocumento(id: string, { para, asunto, mensaje }: { para: string; asunto: string; mensaje: string }) {
  return hacer(async (db) => {
    const destinos = [...new Set(para.split(/[\s,;]+/).filter(Boolean))];
    if (!destinos.length) throw new Error("Escribí a quién se lo mandás.");
    const mal = destinos.find((d) => !/^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(d));
    if (mal) throw new Error(`"${mal}" no es una dirección de mail.`);
    if (destinos.length > 20) throw new Error("Son demasiados destinatarios: hasta 20 por mail.");
    const d = sin(await db.from("hon_documentos").select("nombre, formato, ruta").eq("id", id).maybeSingle<{ nombre: string; formato: keyof typeof MIME; ruta: string }>());
    if (!d) throw new Error("El archivo ya no está.");
    const { data, error } = await db.storage.from(BUCKET).download(d.ruta);
    if (error) throw new Error(`No se pudo leer el archivo: ${error.message}`);
    await enviarMail({
      para: destinos, asunto: asunto.trim() || d.nombre, texto: mensaje,
      adjuntos: [{ filename: d.nombre, content: Buffer.from(await data.arrayBuffer()), contentType: MIME[d.formato] }],
    });
    return `Enviado a ${destinos.join(", ")}.`;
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
