"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requerirAdmin } from "@/lib/auth";
import { normalizar } from "@/lib/clickup";
import { clienteDe } from "@/lib/clientes";
import { actividadDeLista } from "./_lib/actividad";
import { aCeldas, columnasDe, diferencias, esPeriodo, nombreMes, TIPOS_NOVEDAD, type FechaActividad, type Prorrateo, type TipoNovedad } from "./_lib/calculo";
import { cargarMes, leerColaboradores, leerConfig, leerObras, sin } from "./_lib/datos";
import { exportarMes, BUCKET } from "./_lib/exportar";
import { leerPlanilla } from "./_lib/importar";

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

export async function guardarAjuste(periodo: string, pct: number, bases: { colaborador_id: string; base: number }[]) {
  return hacer(async (db) => {
    if (!esNumero(pct) || Math.abs(pct) > 1) throw new Error("El porcentaje de ajuste no es válido.");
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
      : await db.from("hon_colaboradores").insert({ ...datos, orden: (await leerColaboradores(db)).reduce((a, c) => Math.max(a, c.orden), 0) + 1 });
    if (error) throw new Error(error.code === "23505" ? "Ya hay un colaborador con ese nombre." : error.message);
    return `${nombre}: guardado.`;
  });
}

export async function asignarObra(colaborador_id: string, obra_id: string, asignada: boolean) {
  return hacer(async (db) => {
    sin(
      asignada
        ? await db.from("hon_asignaciones").upsert({ colaborador_id, obra_id }, { ignoreDuplicates: true })
        : await db.from("hon_asignaciones").delete().eq("colaborador_id", colaborador_id).eq("obra_id", obra_id),
    );
    return "Obras actualizadas.";
  });
}

export async function guardarObra(_: Resultado | null, f: FormData) {
  return hacer(async (db) => {
    const id = texto(f.get("id"));
    const nombre = texto(f.get("nombre"));
    if (!nombre) throw new Error("Falta el nombre de la obra.");
    const datos = {
      nombre, grupo: texto(f.get("grupo")) || null, obra_id: texto(f.get("obra_id")) || null,
      fija: f.get("fija") === "on", activa: !id || f.get("activa") === "on",
    };
    const { error } = id
      ? await db.from("hon_obras").update(datos).eq("id", id)
      : await db.from("hon_obras").insert({ ...datos, orden: (await leerObras(db)).reduce((a, o) => Math.max(a, o.orden), 0) + 1 });
    if (error) throw new Error(error.code === "23505" ? "Ya hay una obra con ese nombre." : error.message);
    return `${nombre}: guardada.`;
  });
}

/** Vincula por nombre las obras de honorarios con las de la app y agrega las activas que falten. */
export async function traerObras() {
  return hacer(async (db) => {
    const [propias, app] = await Promise.all([
      leerObras(db),
      db.from("obras").select("id, nombre, activa").order("nombre").returns<{ id: string; nombre: string; activa: boolean }[]>().then(sin),
    ]);
    const usadas = new Set(propias.map((o) => o.obra_id).filter(Boolean));
    let vinculadas = 0;
    const nuevas: object[] = [];
    let orden = propias.reduce((a, o) => Math.max(a, o.orden), 0);
    for (const o of app ?? []) {
      if (usadas.has(o.id)) continue;
      const igual = propias.find((p) => normalizar(p.nombre) === normalizar(o.nombre));
      if (igual) {
        if (igual.obra_id) continue;
        sin(await db.from("hon_obras").update({ obra_id: o.id }).eq("id", igual.id));
        vinculadas++;
      } else if (o.activa) nuevas.push({ nombre: o.nombre, grupo: clienteDe(o.nombre), obra_id: o.id, orden: ++orden });
    }
    if (nuevas.length) sin(await db.from("hon_obras").insert(nuevas));
    return vinculadas || nuevas.length ? `${vinculadas} obras vinculadas y ${nuevas.length} agregadas.` : "No hay obras nuevas para traer.";
  });
}

export async function guardarConfig(datos: { redondeo: number; valor_dia: number; iva: number; razones: string; campo_pago: string; fecha_actividad: string }) {
  return hacer(async (db) => {
    const razones = [...new Set(datos.razones.split(",").map((r) => r.trim().toUpperCase()).filter(Boolean))];
    if (!razones.length) throw new Error("Cargá al menos una razón social.");
    if ([datos.redondeo, datos.valor_dia, datos.iva].some((n) => !esNumero(n) || n < 0) || datos.iva > 1) throw new Error("Hay un número que no es válido.");
    if (!datos.campo_pago.trim()) throw new Error("Falta el nombre del campo de ClickUp.");
    sin(await db.from("hon_config").update({
      redondeo: datos.redondeo, valor_dia: datos.valor_dia, iva: datos.iva, razones,
      campo_pago: datos.campo_pago.trim(), fecha_actividad: datos.fecha_actividad as FechaActividad,
    }).eq("id", true));
    return "Configuración guardada.";
  });
}

/** Carga la planilla de Excel que se usaba hasta ahora. Los meses que ya tienen honorarios en la app no se tocan. */
export async function importarPlanilla(_: Resultado | null, f: FormData) {
  return hacer(async (db) => {
    const archivo = f.get("archivo");
    if (!(archivo instanceof File) || !archivo.size) throw new Error("Elegí el archivo de Excel.");
    const p = await leerPlanilla(await archivo.arrayBuffer());
    const avisos = [...p.avisos];

    const yaColaboradores = await leerColaboradores(db);
    const nuevosC = p.colaboradores.filter((c) => !yaColaboradores.some((y) => normalizar(y.nombre) === normalizar(c.nombre)));
    if (nuevosC.length)
      sin(await db.from("hon_colaboradores").insert(nuevosC.map((c) => ({ nombre: c.nombre, puesto: c.puesto, razon_social: c.razon_social, iva: c.iva, ajusta: c.ajusta, orden: p.colaboradores.indexOf(c) + 1 }))));
    const yaObras = await leerObras(db);
    const nuevasO = p.obras.filter((o) => !yaObras.some((y) => normalizar(y.nombre) === normalizar(o.nombre)));
    if (nuevasO.length)
      sin(await db.from("hon_obras").insert(nuevasO.map((o) => ({ nombre: o.nombre, grupo: o.grupo, fija: /^oficina/i.test(o.nombre), orden: p.obras.indexOf(o) + 1 }))));

    const [colaboradores, obras] = await Promise.all([leerColaboradores(db), leerObras(db)]);
    const idC = (n: string) => colaboradores.find((c) => normalizar(c.nombre) === normalizar(n))!.id;
    const idO = (n: string) => obras.find((o) => normalizar(o.nombre) === normalizar(n))!.id;
    const asignaciones = p.colaboradores.filter((c) => nuevosC.includes(c)).flatMap((c) => c.obras.map((o) => ({ colaborador_id: idC(c.nombre), obra_id: idO(o) })));
    if (asignaciones.length) sin(await db.from("hon_asignaciones").upsert(asignaciones, { ignoreDuplicates: true }));
    if (p.valor_dia && !(await leerConfig(db)).valor_dia) sin(await db.from("hon_config").update({ valor_dia: p.valor_dia }).eq("id", true));

    const conDatos = new Set(sin(await db.from("hon_honorarios").select("periodo").in("periodo", p.meses.map((m) => m.periodo)).returns<{ periodo: string }[]>())?.map((h) => h.periodo));
    const meses = p.meses.filter((m) => !conDatos.has(m.periodo));
    if (conDatos.size) avisos.push(`Ya estaban cargados y no se tocaron: ${[...conDatos].sort().map(nombreMes).join(", ")}.`);
    for (const m of meses) {
      sin(await db.from("hon_meses").upsert({ periodo: m.periodo, pct: m.pct, ipc_real: m.ipc_real, estado: "abierto" }));
      const filas = Object.entries(m.bases).map(([nombre, base]) => {
        const c = p.colaboradores.find((x) => x.nombre === nombre)!;
        return { periodo: m.periodo, colaborador_id: idC(nombre), base, razon_social: c.razon_social, iva: c.iva };
      });
      if (filas.length) sin(await db.from("hon_honorarios").insert(filas));
    }
    if (meses.some((m) => m.periodo === p.periodo)) {
      sin(await db.from("hon_novedades").delete().eq("periodo", p.periodo));
      if (p.novedades.length)
        sin(await db.from("hon_novedades").insert(p.novedades.map((n) => ({
          periodo: p.periodo, colaborador_id: idC(n.colaborador), tipo: n.tipo, cantidad: n.cantidad, unitario: n.unitario, detalle: n.detalle,
        }))));
      sin(await db.from("hon_prorrateo").delete().eq("periodo", p.periodo));
      if (p.prorrateo.length)
        sin(await db.from("hon_prorrateo").insert(p.prorrateo.map((x) => ({
          periodo: p.periodo, colaborador_id: idC(x.colaborador), obra_id: idO(x.obra), concepto: x.concepto, importe: x.importe,
        }))));
    }
    // Los meses pagados quedan confirmados; el último, solo si el prorrateo cierra
    const cerrados = meses.filter((m) => Object.keys(m.bases).length && m.periodo !== p.periodo).map((m) => m.periodo);
    if (cerrados.length) sin(await db.from("hon_meses").update({ estado: "confirmado", confirmado_at: new Date().toISOString() }).in("periodo", cerrados));
    return { ok: true, mensaje: `Planilla importada: ${meses.length} meses, ${nuevosC.length} colaboradores y ${nuevasO.length} obras nuevas.`, avisos };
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

/** Lee de ClickUp la actividad del mes de algunas obras. Se llama de a pocas para que ninguna llamada tarde demasiado. */
export async function traerActividad(periodo: string, obras: string[]): Promise<Resultado> {
  const { supabase: db } = await requerirAdmin();
  try {
    await mesAbierto(db, periodo);
    const config = await leerConfig(db);
    const filas = sin(await db.from("hon_obras").select("id, nombre, obras(clickup_list_id)").in("id", obras.slice(0, 10))
      .returns<{ id: string; nombre: string; obras: { clickup_list_id: string | null } | null }[]>());
    const avisos: string[] = [];
    await Promise.all((filas ?? []).map(async (o) => {
      try {
        const lista = o.obras?.clickup_list_id;
        if (!lista) return;
        const r = await actividadDeLista(lista, periodo, config.campo_pago, config.fecha_actividad);
        sin(await db.from("hon_actividad").upsert({ periodo, obra_id: o.id, ...r, actualizado_at: new Date().toISOString() }));
      } catch (e) {
        avisos.push(`${o.nombre}: ${errorDe(e)}`);
      }
    }));
    return { ok: true, mensaje: "", avisos };
  } catch (e) {
    return { ok: false, mensaje: errorDe(e) };
  }
}

export async function guardarPlanilla(periodo: string, filas: Prorrateo[], razones: Record<string, string>) {
  return hacer(async (db) => {
    if (!esPeriodo(periodo)) throw new Error("El mes no es válido.");
    if (filas.some((f) => !esNumero(f.importe) || f.importe < 0)) throw new Error("Hay un importe que no es válido.");
    const validas = (await leerConfig(db)).razones;
    const actuales = Object.fromEntries((await cargarMes(db, periodo)).personas.map((p) => [p.colaborador.id, p.honorario.razon_social]));
    if (Object.entries(razones).some(([id, r]) => !validas.includes(r) && actuales[id] !== r)) throw new Error("La razón social no es válida.");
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
