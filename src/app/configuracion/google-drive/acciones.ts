"use server";

import { revalidatePath } from "next/cache";
import { requerirAdmin } from "@/lib/auth";
import type { Resultado } from "@/app/acciones";
import { guardarConexion, leerConexion, tokenDe, type Conexion } from "@/lib/drive/conexion";
import { crearCarpeta, leerArchivo, listarCarpeta, MIME_CARPETA, revocar } from "@/lib/drive/google";
import { comparativasSueltas, guardarEnDrive, marcarPendientes, pendientesDeDrive } from "@/lib/drive/guardar";
import { mediosPendientes, mudarInforme } from "@/lib/drive/medios";
import { errorDe, NOMBRE_TIPO, type CarpetaDrive, type TipoDocumento } from "@/lib/drive/tipos";

/** Guarda el ID y el secreto que da Google al crear el acceso. */
export async function guardarClaves(formData: FormData): Promise<Resultado> {
  await requerirAdmin();
  const client_id = String(formData.get("client_id") ?? "").trim();
  const client_secret = String(formData.get("client_secret") ?? "").trim();
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(client_id))
    return { ok: false, mensaje: "El ID de cliente no parece correcto: termina en .apps.googleusercontent.com." };
  if (client_secret.length < 10) return { ok: false, mensaje: "Falta el secreto del cliente." };
  try {
    // Un permiso dado con otras claves deja de servir
    await guardarConexion({ client_id, client_secret, refresh_token: null, error: null });
  } catch (e) {
    return { ok: false, mensaje: `No se pudo guardar: ${errorDe(e)}` };
  }
  revalidatePath("/configuracion/google-drive");
  return { ok: true, mensaje: "Claves guardadas. Ahora conectá la cuenta." };
}

export async function desconectarDrive(): Promise<Resultado> {
  await requerirAdmin();
  const c = await leerConexion();
  if (c?.refresh_token) await revocar(c.refresh_token).catch(() => {});
  try {
    await guardarConexion({ refresh_token: null, error: null });
  } catch (e) {
    return { ok: false, mensaje: errorDe(e) };
  }
  revalidatePath("/configuracion/google-drive");
  return { ok: true, mensaje: "Cuenta desconectada. Lo que ya está en Drive queda como está." };
}

/** Las carpetas del Drive las recorre solo quien conectó su cuenta. */
async function miDrive() {
  const { user } = await requerirAdmin();
  const c = await leerConexion();
  if (!c?.refresh_token) throw new Error("Google Drive no está conectado.");
  if (c.usuario_id !== user.id) throw new Error("Las carpetas las elige quien conectó la cuenta de Google.");
  return { c, token: await tokenDe(c) };
}

export type ListaCarpetas = { ok: true; carpetas: CarpetaDrive[] } | { ok: false; mensaje: string };

/** Subcarpetas de una carpeta ("root" es Mi unidad). */
export async function verCarpetas(padre: string): Promise<ListaCarpetas> {
  try {
    const { token } = await miDrive();
    const lista = await listarCarpeta(token, padre, { soloCarpetas: true });
    return { ok: true, carpetas: lista.map((x) => ({ id: x.id, nombre: x.name })) };
  } catch (e) {
    return { ok: false, mensaje: errorDe(e) };
  }
}

/** Crea una carpeta. Si ahí ya hay una con ese nombre, devuelve esa: reintentar no la duplica. */
export async function nuevaCarpeta(padre: string, nombre: string): Promise<{ ok: true; carpeta: CarpetaDrive } | { ok: false; mensaje: string }> {
  if (!nombre.trim()) return { ok: false, mensaje: "Escribí el nombre de la carpeta." };
  try {
    const { token } = await miDrive();
    const r = (await listarCarpeta(token, padre, { soloCarpetas: true, nombre: nombre.trim() }))[0] ?? (await crearCarpeta(token, padre, nombre.trim()));
    return { ok: true, carpeta: { id: r.id, nombre: r.name } };
  } catch (e) {
    return { ok: false, mensaje: errorDe(e) };
  }
}

/** Elige dónde se guarda un tipo de documento; null deja de guardarlo. */
export async function elegirCarpeta(tipo: TipoDocumento, id: string | null): Promise<Resultado> {
  if (!Object.hasOwn(NOMBRE_TIPO, tipo)) return { ok: false, mensaje: "Tipo de documento desconocido." };
  try {
    const { c, token } = await miDrive();
    const carpetas = { ...c.carpetas };
    if (id === null) delete carpetas[tipo];
    else {
      const f = await leerArchivo(token, id);
      if (!f || f.trashed || f.mimeType !== MIME_CARPETA) return { ok: false, mensaje: "No encontré esa carpeta en Drive." };
      if (carpetas[tipo] && carpetas[tipo].id !== f.id) await marcarPendientes(tipo);
      carpetas[tipo] = { id: f.id, nombre: f.name };
    }
    await guardarConexion({ carpetas });
  } catch (e) {
    return { ok: false, mensaje: errorDe(e) };
  }
  revalidatePath("/configuracion/google-drive");
  return { ok: true, mensaje: id ? "Carpeta guardada." : "Ese tipo ya no se guarda en Drive." };
}

export type Tanda = { hechos: number; quedan: number; errores: string[] };

/**
 * Guarda en Drive una tanda de documentos pendientes. La pantalla la llama hasta que no quede ninguno;
 * `desde` es cuándo empezó, para no reintentar sin fin los que fallan.
 */
export async function guardarPendientes(desde: string): Promise<Tanda> {
  await requerirAdmin();
  return porTandas(desde, pendientesDeDrive);
}

/** Pasa a la carpeta de su rubro una tanda de las comparativas que estaban sueltas en la de la obra. Se llama igual que guardarPendientes. */
export async function ordenarComparativas(desde: string): Promise<Tanda> {
  await requerirAdmin();
  return porTandas(desde, comparativasSueltas, true);
}

type Falta = { tipo: TipoDocumento; id: string; intentado: string | null };

async function porTandas(desde: string, faltan: (c: Conexion) => Promise<Falta[]>, ordenar = false): Promise<Tanda> {
  const inicio = Date.now();
  const c = await leerConexion();
  if (!c?.refresh_token) return { hechos: 0, quedan: 0, errores: ["Google Drive no está conectado."] };
  let lista: Falta[];
  try {
    lista = (await faltan(c)).filter((p) => !p.intentado || Date.parse(p.intentado) < Date.parse(desde));
  } catch (e) {
    return { hechos: 0, quedan: 0, errores: [errorDe(e)] };
  }
  const errores: string[] = [];
  let hechos = 0;
  let n = 0;
  // De a dos: cada PDF ocupa memoria
  while (n < lista.length && Date.now() - inicio < 25_000) {
    const par = lista.slice(n, n + 2);
    n += par.length;
    for (const r of await Promise.all(par.map((p) => guardarEnDrive(p.tipo, p.id, { ordenar })))) {
      if (r.ok) hechos++;
      else errores.push(r.mensaje);
    }
  }
  if (n >= lista.length) revalidatePath("/configuracion/google-drive");
  return { hechos, quedan: lista.length - n, errores };
}

/**
 * Muda a Google una tanda de los originales que siguen en Supabase. La pantalla la llama hasta que no quede ninguno.
 * Borra cada original después de comprobar que llegó: la inicia solo un administrador, con la cuenta a la vista.
 */
export async function mudarOriginales(desde: string): Promise<Tanda> {
  await requerirAdmin();
  const hasta = Date.now() + 25_000;
  const errores: string[] = [];
  let hechos = 0;
  let quedan = 0;
  try {
    const c = await leerConexion();
    if (!c?.refresh_token || !c.medios_desde) return { hechos, quedan, errores: ["Google no está conectado."] };
    const faltan = async () => (await mediosPendientes(c)).listos.filter((p) => !p.intentado_at || Date.parse(p.intentado_at) < Date.parse(desde));
    for (const id of new Set((await faltan()).map((p) => p.informe_id))) {
      if (Date.now() > hasta) break;
      const r = await mudarInforme(id, { hasta, cuales: (p) => !p.intentado_at || Date.parse(p.intentado_at) < Date.parse(desde) });
      hechos += r.hechos;
      errores.push(...r.errores);
    }
    quedan = (await faltan()).length;
  } catch (e) {
    errores.push(errorDe(e));
  }
  if (!quedan) revalidatePath("/configuracion/google-drive");
  return { hechos, quedan, errores };
}
