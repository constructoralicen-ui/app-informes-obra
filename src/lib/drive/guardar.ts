import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todasLasFilas } from "@/lib/presupuestos/datos";
import { createAdminClient } from "@/lib/supabase/server";
import { leerConexion, tokenDe, type Conexion } from "./conexion";
import { FUENTES, MIME, TIPOS_ACTIVOS, type DocumentoDrive } from "./documentos";
import { copiarArchivo, crearCarpeta, ErrorDrive, leerArchivo, listarCarpeta, reservarId, subirArchivo } from "./google";
import { errorDe, seGuardaSolo, SIN_CERRAR, type EnlaceDrive, type Formato, type TipoDocumento } from "./tipos";

const ZONA = "America/Argentina/Buenos_Aires";
const ESPERA = 15_000;
export const TURNO = 3 * 60_000;
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ahora = () => new Date().toISOString();

interface FilaDocumento {
  tipo: TipoDocumento;
  documento_id: string;
  pedido_at: string | null;
  intentado_at: string | null;
  guardado_at: string | null;
  error: string | null;
}
interface FilaArchivo {
  formato: Formato;
  archivo_id: string;
  nombre: string;
  carpeta_id: string;
  enlace: string | null;
  md5: string | null;
  subido_at: string | null;
}

const alDia = (f: Pick<FilaDocumento, "pedido_at" | "guardado_at"> | null | undefined) =>
  !!f?.guardado_at && (!f.pedido_at || Date.parse(f.pedido_at) <= Date.parse(f.guardado_at));

const nombreViejo = (tipo: TipoDocumento, nombre: string) => !!FUENTES[tipo]?.nombreVigente && !FUENTES[tipo].nombreVigente.test(nombre);

/**
 * Avisa que un documento cambió: se guarda en Drive unos segundos después de responder. Si mientras tanto
 * vuelve a cambiar (la pantalla guarda sola a cada rato), sube una sola vez, con lo último. Los tipos que no se guardan
 * solos no se suben: si ya estaban en Drive, quedan desactualizados hasta que alguien los vuelva a pedir.
 * Llamarla desde una Server Action o una ruta, después de verificar permisos y guardar en la base.
 */
export function programarEnDrive(tipo: TipoDocumento, id: string) {
  after(async () => {
    try {
      const c = await leerConexion();
      if (!c?.refresh_token || !c.carpetas[tipo]) return;
      const db = createAdminClient();
      const marca = ahora();
      if (!seGuardaSolo(tipo)) {
        const { error } = await db.from("drive_documentos").update({ pedido_at: marca }).eq("tipo", tipo).eq("documento_id", id);
        if (error) throw new Error(error.message);
        return;
      }
      const { error } = await db.from("drive_documentos").upsert({ tipo, documento_id: id, pedido_at: marca });
      if (error) throw new Error(error.message);
      await dormir(ESPERA);
      const { data } = await db.from("drive_documentos").select("pedido_at").eq("tipo", tipo).eq("documento_id", id).maybeSingle();
      if (!data?.pedido_at || Date.parse(data.pedido_at) !== Date.parse(marca)) return; // cambió otra vez: lo sube ese cambio
      await guardarEnDrive(tipo, id);
    } catch (e) {
      console.error("Google Drive", tipo, id, errorDe(e));
    }
  });
}

/** Reserva el documento para que no lo suban dos a la vez. */
export async function tomarTurno(db: SupabaseClient, tipo: TipoDocumento | "medios", id: string) {
  await db.from("drive_documentos").upsert({ tipo, documento_id: id }, { onConflict: "tipo,documento_id", ignoreDuplicates: true });
  for (let n = 0; n < 30; n++) {
    const { data, error } = await db
      .from("drive_documentos")
      .update({ ocupado_hasta: new Date(Date.now() + TURNO).toISOString(), intentado_at: ahora() })
      .eq("tipo", tipo)
      .eq("documento_id", id)
      .or(`ocupado_hasta.is.null,ocupado_hasta.lt.${ahora()}`)
      .select("documento_id");
    if (error) throw new Error(error.message);
    if (data?.length) return;
    await dormir(2000);
  }
  throw new Error("Se está guardando en Drive en este momento. Probá de nuevo en un minuto.");
}

/** Guarda ahora un documento en Drive. No verifica permisos: hacerlo antes. Con ordenar, pasa a su subcarpeta lo guardado antes de que existieran. */
export async function guardarEnDrive(tipo: TipoDocumento, id: string, { ordenar = false } = {}): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  const db = createAdminClient();
  const fila = (cambios: Partial<FilaDocumento> & { ocupado_hasta?: null }) =>
    db.from("drive_documentos").update(cambios).eq("tipo", tipo).eq("documento_id", id);
  let turno = false;
  try {
    const c = await leerConexion();
    const raiz = c?.carpetas[tipo];
    if (!c?.refresh_token || !raiz) return { ok: false, mensaje: "Falta elegir la carpeta de Google Drive en Configuración > Google Drive." };
    const { cerrado } = FUENTES[tipo] ?? {};
    if (cerrado && !(await cerrado(db, id))) return { ok: false, mensaje: SIN_CERRAR };
    await tomarTurno(db, tipo, id);
    turno = true;
    const inicio = ahora(); // lo que cambie desde acá queda pendiente
    const doc = await FUENTES[tipo]?.generar(db, id);
    if (!doc) {
      await db.from("drive_documentos").delete().eq("tipo", tipo).eq("documento_id", id);
      return { ok: false, mensaje: "El documento todavía no está listo o ya no existe." };
    }
    await subirDocumento(db, c, raiz.id, tipo, id, doc, ordenar);
    const { error } = await fila({ guardado_at: inicio, error: null, ocupado_hasta: null });
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (e) {
    const mensaje = errorDe(e);
    if (turno) await fila({ error: mensaje, ocupado_hasta: null });
    return { ok: false, mensaje };
  }
}

async function subirDocumento(db: SupabaseClient, c: Conexion, raiz: string, tipo: TipoDocumento, id: string, doc: DocumentoDrive, ordenar: boolean) {
  const token = await tokenDe(c);
  const deLaObra = await carpetaDeObra(db, token, raiz, tipo, doc.obra);
  const { data } = await db.from("drive_archivos").select("*").eq("tipo", tipo).eq("documento_id", id).returns<FilaArchivo[]>();
  let subcarpeta: string | null = null;

  for (const a of doc.archivos) {
    // Con "/" o "\" en el nombre, algunas computadoras no dejan descargarlo
    const nombre = `${a.nombre.replace(/[\\/]+/g, "-").trim()}.${a.formato}`;
    const antes = data?.find((x) => x.formato === a.formato);
    const enDrive = antes ? await leerArchivo(token, antes.archivo_id) : null;
    const existe = !!enDrive && !enDrive.trashed;
    // Lo guardado suelto en la obra, antes de que hubiera subcarpetas, se queda ahí hasta que un administrador pida ordenarlo
    const suelto = existe && !!doc.subcarpeta && antes!.carpeta_id === deLaObra;
    const carpeta = !doc.subcarpeta || (suelto && !ordenar)
      ? deLaObra
      : (subcarpeta ??= await carpetaDeObra(db, token, deLaObra, tipo, { id: null, nombre: doc.subcarpeta }));
    const clave = { tipo, documento_id: id, formato: a.formato };
    const guardarFila = async (cambios: Omit<FilaArchivo, "formato">) => {
      const { error } = await db.from("drive_archivos").upsert({ ...clave, ...cambios });
      if (error) throw new Error(error.message);
    };

    let archivoId = antes?.archivo_id ?? "";
    if (!existe) {
      // Primera vez, o lo borraron en Drive. El id queda anotado antes de subir para no duplicar si algo se corta
      if (!antes || antes.subido_at || enDrive) archivoId = await reservarId(token);
      await guardarFila({ archivo_id: archivoId, nombre, carpeta_id: carpeta, enlace: null, md5: null, subido_at: null });
    } else if (antes!.md5 && enDrive.md5Checksum && enDrive.md5Checksum !== antes!.md5) {
      // Lo editaron en Drive: esa versión se conserva aparte antes de actualizar
      const cuando = new Date().toLocaleString("sv-SE", { timeZone: ZONA }).slice(0, 16).replace(":", ".");
      await copiarArchivo(token, archivoId, enDrive.name.replace(/(\.\w+)?$/, ` (editado en Drive, ${cuando})$1`), enDrive.parents?.[0] ?? carpeta);
    }

    // Si en Drive lo renombraron o lo movieron, se respeta; solo se cambia si cambió en la app
    const mover = existe && antes!.carpeta_id !== carpeta && !(suelto && !enDrive.parents?.includes(deLaObra));
    const subido = await subirArchivo(token, {
      id: archivoId,
      nuevo: !existe,
      nombre: !existe || antes!.nombre !== nombre ? nombre : undefined,
      carpeta,
      sacarDe: mover ? enDrive.parents?.filter((p) => p !== carpeta) : undefined,
      mime: MIME[a.formato],
      datos: a.datos,
    });
    await guardarFila({
      archivo_id: subido.id,
      nombre,
      carpeta_id: carpeta,
      enlace: subido.webViewLink ?? `https://drive.google.com/file/d/${subido.id}/view`,
      md5: subido.md5Checksum ?? null,
      subido_at: ahora(),
    });
  }
}

/** Subcarpeta de la obra (o de otra cosa, si la obra va sin id): la que ya se usó, una que tenga ese nombre, o una nueva. */
export async function carpetaDeObra(db: SupabaseClient, token: string, raiz: string, tipo: TipoDocumento | "medios", obra: DocumentoDrive["obra"]): Promise<string> {
  const nombre = obra?.nombre.trim() || "Sin obra";
  const clave = { tipo, raiz_id: raiz, obra: obra?.id ?? `nombre:${nombre}` };
  const anotada = async () =>
    (await db.from("drive_carpetas").select("carpeta_id").match(clave).maybeSingle()).data?.carpeta_id as string | undefined;

  const previa = await anotada();
  if (previa) {
    const f = await leerArchivo(token, previa);
    if (f && !f.trashed) return previa;
    await db.from("drive_carpetas").delete().match({ ...clave, carpeta_id: previa });
  }
  const conNombre = (await listarCarpeta(token, raiz, { soloCarpetas: true, nombre }))[0];
  const propuesta = conNombre?.id ?? (await reservarId(token));
  // Si dos documentos de la misma obra llegan juntos, los dos terminan usando la carpeta que se anotó primero
  await db.from("drive_carpetas").upsert({ ...clave, carpeta_id: propuesta }, { onConflict: "tipo,raiz_id,obra", ignoreDuplicates: true });
  const elegida = (await anotada()) ?? propuesta;
  if (conNombre && elegida === conNombre.id) return elegida;
  try {
    await crearCarpeta(token, raiz, nombre, elegida);
  } catch (e) {
    // 409: ya la creó el otro
    if (!(e instanceof ErrorDrive && e.status === 409)) {
      await db.from("drive_carpetas").delete().match({ ...clave, carpeta_id: elegida });
      throw e;
    }
  }
  return elegida;
}

/** Enlaces de un documento; si no estaba guardado o le faltan cambios, lo guarda primero. Si está abierto, da el último que se guardó. */
export async function enlacesDe(tipo: TipoDocumento, id: string): Promise<{ enlaces: EnlaceDrive[]; guardado: string; aviso?: string }> {
  const db = createAdminClient();
  const leer = () =>
    Promise.all([
      db.from("drive_documentos").select("pedido_at, guardado_at").eq("tipo", tipo).eq("documento_id", id).maybeSingle<Pick<FilaDocumento, "pedido_at" | "guardado_at">>(),
      db.from("drive_archivos").select("*").eq("tipo", tipo).eq("documento_id", id).eq("formato", "pdf").returns<FilaArchivo[]>(),
    ]);
  // Los Excel que se guardaban antes siguen en Drive, pero ya no se actualizan: no se ofrecen
  let [{ data: doc }, { data: archivos }] = await leer();
  const { cerrado } = FUENTES[tipo] ?? {};
  const abierto = !!cerrado && !(await cerrado(db, id));
  if (abierto && !archivos?.some((a) => a.enlace)) throw new Error(SIN_CERRAR);
  if (!abierto && (!alDia(doc) || !archivos?.length || nombreViejo(tipo, archivos[0].nombre))) {
    const r = await guardarEnDrive(tipo, id);
    if (!r.ok) throw new Error(r.mensaje);
    [{ data: doc }, { data: archivos }] = await leer();
  }
  return {
    enlaces: (archivos ?? []).flatMap((a) => (a.enlace ? [{ formato: a.formato, nombre: a.nombre, enlace: a.enlace }] : [])),
    guardado: (abierto ? archivos?.[0]?.subido_at : doc?.guardado_at) ?? ahora(),
    ...(abierto ? { aviso: "La comparativa está abierta: este es el último PDF que se guardó. Se actualiza al finalizarla." } : {}),
  };
}

/** Lo que falta guardar en Drive (de los tipos que se guardan solos y tienen carpeta) y lo que falló la última vez. */
export async function pendientesDeDrive(c: Conexion) {
  const db = createAdminClient();
  const tipos = TIPOS_ACTIVOS.filter((t) => seGuardaSolo(t) && c.carpetas[t]);
  const [{ data: filas, error }, archivos, listas] = await Promise.all([
    leerDocumentos(db),
    todasLasFilas<{ tipo: TipoDocumento; documento_id: string; nombre: string }>((a, b) =>
      db.from("drive_archivos").select("tipo, documento_id, nombre").eq("formato", "pdf").order("tipo").order("documento_id").range(a, b),
    ),
    Promise.all(tipos.map(async (tipo) => ({ tipo, ids: await FUENTES[tipo]!.listar(db) }))),
  ]);
  if (error) throw new Error(error);
  const estado = new Map(filas.map((f) => [`${f.tipo}:${f.documento_id}`, f]));
  const viejos = new Set(archivos.filter((a) => nombreViejo(a.tipo, a.nombre)).map((a) => `${a.tipo}:${a.documento_id}`));
  return listas.flatMap(({ tipo, ids }) =>
    ids.flatMap((id) => {
      const f = estado.get(`${tipo}:${id}`);
      return alDia(f) && !viejos.has(`${tipo}:${id}`) ? [] : [{ tipo, id, intentado: f?.intentado_at ?? null, error: f?.error ?? null }];
    }),
  );
}

/** Comparativas que quedaron sueltas en la carpeta de la obra, de antes de que hubiera una por rubro. */
export async function comparativasSueltas(c: Conexion) {
  const raiz = c.carpetas.comparativa?.id;
  if (!raiz) return [];
  const db = createAdminClient();
  const [obras, archivos, vigentes, { data: filas, error }] = await Promise.all([
    todasLasFilas<{ carpeta_id: string }>((a, b) =>
      db.from("drive_carpetas").select("carpeta_id").eq("tipo", "comparativa").eq("raiz_id", raiz).order("obra").range(a, b),
    ),
    todasLasFilas<{ documento_id: string; carpeta_id: string }>((a, b) =>
      db.from("drive_archivos").select("documento_id, carpeta_id").eq("tipo", "comparativa").eq("formato", "pdf").not("subido_at", "is", null).order("documento_id").range(a, b),
    ),
    FUENTES.comparativa!.listar(db),
    leerDocumentos(db),
  ]);
  if (error) throw new Error(error);
  const deObra = new Set(obras.map((o) => o.carpeta_id));
  const existen = new Set(vigentes);
  const intentos = new Map(filas.filter((f) => f.tipo === "comparativa").map((f) => [f.documento_id, f.intentado_at]));
  return archivos
    .filter((a) => deObra.has(a.carpeta_id) && existen.has(a.documento_id))
    .map((a) => ({ tipo: "comparativa" as const, id: a.documento_id, intentado: intentos.get(a.documento_id) ?? null }));
}

async function leerDocumentos(db: SupabaseClient): Promise<{ data: FilaDocumento[]; error: string | null }> {
  const data: FilaDocumento[] = [];
  for (let desde = 0; ; desde += 1000) {
    const r = await db.from("drive_documentos").select("*").order("tipo").order("documento_id").range(desde, desde + 999).returns<FilaDocumento[]>();
    if (r.error) return { data, error: r.error.message };
    data.push(...(r.data ?? []));
    if ((r.data?.length ?? 0) < 1000) return { data, error: null };
  }
}

/** Otra carpeta para ese tipo: todo lo guardado vuelve a quedar pendiente y se muda al guardarlo. */
export async function marcarPendientes(tipo: TipoDocumento) {
  const { error } = await createAdminClient().from("drive_documentos").update({ guardado_at: null }).eq("tipo", tipo);
  if (error) throw new Error(error.message);
}
