import { createHash } from "crypto";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todasLasFilas } from "@/lib/presupuestos/datos";
import { createAdminClient } from "@/lib/supabase/server";
import { leerConexion, tokenDe, type Conexion } from "./conexion";
import { agregarAlAlbum, descargarFoto, leerFoto, permiteFotos, subirFoto } from "./fotos";
import { descargarArchivo, leerArchivo, reservarId, subirArchivo } from "./google";
import { carpetaDeObra, tomarTurno, TURNO } from "./guardar";
import { errorDe } from "./tipos";

/*
 * Los originales de las fotos van a Google: las de los informes a Drive y las de los partes a Google Fotos. Los audios
 * quedan en Supabase (los que se mudaron antes de ese cambio siguen en Drive, con su enlace en el informe).
 * El original se saca de Supabase solo después de comprobar que llegó bien. En el mismo lugar queda una copia chica
 * de cada foto, así que las pantallas, el PDF, la IA y ClickUp la siguen leyendo igual.
 */

const BUCKET = "evidencias";
/** Mismo tamaño que las fotos del PDF: por eso el PDF no cambia. */
const LADO = 1200;
const TANDA = 8;
const ESPERA = 20_000;
const ahora = () => new Date().toISOString();
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Destino = "drive" | "fotos";
interface Pendiente {
  archivo_id: string;
  informe_id: string;
  tipo: "foto";
  created_at: string;
  obra_id: string;
  informe_tipo: "visita" | "semanal";
  bytes: number;
  intentado_at: string | null;
  error: string | null;
}
interface Fila {
  archivo_id: string;
  destino: Destino;
  google_id: string | null;
  enlace: string | null;
  md5: string | null;
  bytes: number;
  subido_at: string | null;
  liberado_at: string | null;
}
interface Album {
  obra_id: string;
  album_id: string;
  creado_at: string;
}

const destinoDe = (p: Pick<Pendiente, "informe_tipo">): Destino => (p.informe_tipo === "semanal" ? "fotos" : "drive");

/** Tiene dónde ir: una carpeta elegida, o el permiso de Google Fotos y el álbum de la obra. */
const tieneLugar = (c: Conexion, albumes: Map<string, Album>, p: Pendiente) =>
  destinoDe(p) === "fotos" ? permiteFotos(c.permisos) && albumes.has(p.obra_id) : !!c.carpetas.informe;

const leerAlbumes = async (db: SupabaseClient) => {
  const { data, error } = await db.from("fotos_albumes").select("obra_id, album_id, creado_at").returns<Album[]>();
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((a) => [a.obra_id, a]));
};

const leerPendientes = (db: SupabaseClient, informe?: string) =>
  todasLasFilas<Pendiente>((a, b) => {
    // Lo que todavía no tiene obra espera: su carpeta y su álbum dependen de ella
    const q = db.from("google_medios_pendientes").select("*").eq("tipo", "foto").not("obra_id", "is", null);
    return (informe ? q.eq("informe_id", informe) : q).order("created_at").order("archivo_id").range(a, b);
  });

/** Originales que siguen en Supabase, separados entre los que ya se pueden mudar y los que esperan una carpeta o un álbum. */
export async function mediosPendientes(c: Conexion) {
  const db = createAdminClient();
  const [filas, albumes] = await Promise.all([leerPendientes(db), leerAlbumes(db)]);
  const listos = filas.filter((p) => tieneLugar(c, albumes, p));
  return { listos, esperan: filas.filter((p) => !tieneLugar(c, albumes, p)).map((p) => ({ ...p, destino: destinoDe(p) })) };
}

/** Lo cargado después de conectar la cuenta y crear el álbum se muda solo; lo anterior espera al botón del administrador. */
const esNuevo = (c: Conexion, albumes: Map<string, Album>, p: Pendiente) => {
  const desde = [c.medios_desde, c.conectado_at, destinoDe(p) === "fotos" ? albumes.get(p.obra_id)?.creado_at : null];
  return !!c.medios_desde && desde.every((d) => !d || Date.parse(p.created_at) >= Date.parse(d));
};

/**
 * Muda los originales de las fotos de un informe o parte recién procesado, después de responder. Con el tiempo que sobra
 * reintenta los nuevos que fallaron antes. No verifica permisos: hacerlo antes.
 */
export function programarMudanza(informeId: string) {
  after(async () => {
    try {
      const c = await leerConexion();
      if (!c?.refresh_token || !c.medios_desde) return;
      await dormir(ESPERA); // primero sale el PDF
      const albumes = await leerAlbumes(createAdminClient());
      const nuevo = (p: Pendiente) => esNuevo(c, albumes, p);
      await mudarInforme(informeId, { cuales: nuevo });
      const hasta = Date.now() + 30_000;
      const hace1h = Date.now() - 3600_000;
      const otros = (await mediosPendientes(c)).listos.filter((p) => p.informe_id !== informeId && nuevo(p) && p.intentado_at && Date.parse(p.intentado_at) < hace1h);
      for (const id of new Set(otros.map((p) => p.informe_id))) {
        if (Date.now() > hasta) break;
        await mudarInforme(id, { cuales: nuevo, hasta });
      }
    } catch (e) {
      console.error("Google, fotos", informeId, errorDe(e));
    }
  });
}

export interface Mudados {
  hechos: number;
  errores: string[];
}

/** Lleva a Google los originales pendientes de un informe o parte y libera el lugar en Supabase. */
export async function mudarInforme(id: string, o: { cuales?: (p: Pendiente) => boolean; hasta?: number } = {}): Promise<Mudados> {
  const db = createAdminClient();
  const c = await leerConexion();
  if (!c?.refresh_token) return { hechos: 0, errores: ["Google no está conectado."] };
  const albumes = await leerAlbumes(db);
  const elegir = async () => (await leerPendientes(db, id)).filter((p) => tieneLugar(c, albumes, p) && (o.cuales?.(p) ?? true));
  if (!(await elegir()).length) return { hechos: 0, errores: [] };

  const turno = (hasta: string | null) => db.from("drive_documentos").update({ ocupado_hasta: hasta }).eq("tipo", "medios").eq("documento_id", id);
  await tomarTurno(db, "medios", id);
  const r: Mudados = { hechos: 0, errores: [] };
  try {
    const pendientes = await elegir(); // otro pudo haber mudado algunos mientras esperaba
    const [{ data: informe }, { data: archivos, error }] = await Promise.all([
      db.from("informes").select("titulo, created_at, obras(nombre), tandas(created_at)").eq("id", id).single(),
      db.from("archivos").select("id, tipo, storage_path, mime").eq("informe_id", id).order("created_at"),
    ]);
    if (error || !informe) throw new Error(error?.message ?? "No encontré el informe.");
    const obra = { id: pendientes[0]?.obra_id ?? null, nombre: (informe.obras as unknown as { nombre: string } | null)?.nombre ?? "" };
    // Misma fecha y hora para toda la visita: en Drive quedan juntas
    const cuando = (informe.tandas as unknown as { created_at: string } | null)?.created_at ?? informe.created_at;
    const fecha = new Date(cuando).toLocaleString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).slice(0, 16).replace(":", ".");
    const titulo = `${informe.titulo ?? "Sin título"}`.replace(/[\\/]+/g, "-").trim();

    const lugar = { c, db, obra, albumes };
    for (let n = 0; n < pendientes.length && (!n || !o.hasta || Date.now() < o.hasta); n += TANDA) {
      if (n) await turno(new Date(Date.now() + TURNO).toISOString());
      const tanda = pendientes.slice(n, n + TANDA).flatMap((p) => {
        const a = archivos?.find((x) => x.id === p.archivo_id);
        if (!a) return [];
        const numero = archivos!.filter((x) => x.tipo === a.tipo).indexOf(a) + 1; // el mismo número que muestra la app
        const ext = a.storage_path.match(/\.(\w+)$/)?.[1] ?? "jpg";
        return [{ p, ruta: a.storage_path as string, mime: (a.mime as string | null)?.split(";")[0] || "image/jpeg", nombre: `${fecha} ${titulo} - foto ${numero}.${ext}` }];
      });
      const t = await mudarTanda(lugar, tanda);
      r.hechos += t.hechos;
      r.errores.push(...t.errores);
    }
  } finally {
    await turno(null);
  }
  return r;
}

type EnTanda = { p: Pendiente; ruta: string; mime: string; nombre: string };
type Lugar = { c: Conexion; db: SupabaseClient; obra: { id: string | null; nombre: string }; albumes: Map<string, Album> };
type Listo = EnTanda & { datos: Buffer; fila: Fila };

async function mudarTanda(l: Lugar, tanda: EnTanda[]): Promise<Mudados> {
  const { db, c } = l;
  const r: Mudados = { hechos: 0, errores: [] };
  const anotar = async (archivo_id: string, cambios: Partial<Fila> & { intentado_at?: string; error?: string | null }) => {
    const { error } = await db.from("google_medios").update(cambios).eq("archivo_id", archivo_id);
    if (error) throw new Error(error.message);
  };
  /** Hace un paso con cada archivo. El que falla queda anotado con su error y no sigue: su original no se toca. */
  const paso = async <T extends { p: Pendiente }, S>(lista: T[], hacer: (x: T) => Promise<S | null>): Promise<S[]> => {
    const salida = await Promise.all(
      lista.map(async (x) => {
        try {
          return await hacer(x);
        } catch (e) {
          r.errores.push(errorDe(e));
          await anotar(x.p.archivo_id, { error: errorDe(e) }).catch(() => {});
          return null;
        }
      }),
    );
    return salida.filter((x) => x !== null) as S[];
  };

  const { data: filas, error } = await db.from("google_medios").select("*").in("archivo_id", tanda.map((x) => x.p.archivo_id)).returns<Fila[]>();
  if (error) throw new Error(error.message);
  const token = await tokenDe(c);

  // 1. Leer los originales y dejar anotada su huella
  const listos = await paso(tanda, async (x): Promise<Listo | null> => {
    const id = x.p.archivo_id;
    const antes = filas?.find((f) => f.archivo_id === id);
    if (!antes) {
      const { error: e } = await db.from("google_medios").upsert({ archivo_id: id, destino: destinoDe(x.p) }, { onConflict: "archivo_id", ignoreDuplicates: true });
      if (e) throw new Error(e.message);
    }
    await anotar(id, { intentado_at: ahora() });
    const { data: blob, error: e } = await db.storage.from(BUCKET).download(x.ruta);
    if (e || !blob) throw new Error(`No se pudo leer ${x.nombre}`);
    const datos = Buffer.from(await blob.arrayBuffer());
    const md5 = createHash("md5").update(datos).digest("hex");
    if (antes?.subido_at && antes.md5 && antes.md5 !== md5) {
      // La vez anterior se cortó después de dejar la copia chica: el original ya estaba comprobado
      await anotar(id, { liberado_at: ahora(), error: null });
      r.hechos++;
      return null;
    }
    const fila: Fila = { archivo_id: id, google_id: null, enlace: null, subido_at: null, liberado_at: null, ...antes, destino: antes?.destino ?? destinoDe(x.p), md5, bytes: datos.length };
    await anotar(id, { md5, bytes: datos.length });
    return { ...x, datos, fila };
  });

  // 2. Subirlos y comprobar que llegaron
  const enDrive = await paso(listos.filter((x) => x.fila.destino === "drive"), async (x) => ((await subirADrive(l, token, x, anotar)) ? x : null));
  const enFotos = await subirAFotos(l, token, listos.filter((x) => x.fila.destino === "fotos"), anotar, paso);

  // 3. Recién ahora se libera el lugar en Supabase
  await paso([...enDrive, ...enFotos], async (x) => {
    const chica = await copiaChica(x.datos);
    if (chica.length < x.datos.length) {
      const { error: e } = await db.storage.from(BUCKET).upload(x.ruta, new Uint8Array(chica), { contentType: "image/jpeg", upsert: true });
      if (e) throw new Error(`No se pudo guardar la copia chica de ${x.nombre}: ${e.message}`);
      if (x.mime !== "image/jpeg") await db.from("archivos").update({ mime: "image/jpeg" }).eq("id", x.p.archivo_id);
    }
    await anotar(x.p.archivo_id, { liberado_at: ahora(), error: null });
    r.hechos++;
    return true;
  });
  return r;
}

type Anotar = (archivo_id: string, cambios: Partial<Fila>) => Promise<void>;
type Paso = <T extends { p: Pendiente }, S>(lista: T[], hacer: (x: T) => Promise<S | null>) => Promise<S[]>;

/** "Fotos", salvo en las obras que ya tienen la carpeta con el nombre de cuando también iban los audios. */
async function nombreCarpeta(db: SupabaseClient, deLaObra: string) {
  const anterior = "Fotos y audios";
  const { data } = await db.from("drive_carpetas").select("obra").match({ tipo: "medios", raiz_id: deLaObra, obra: `nombre:${anterior}` }).maybeSingle();
  return data ? anterior : "Fotos";
}

async function subirADrive({ c, db, obra }: Lugar, token: string, x: Listo, anotar: Anotar) {
  const enDrive = x.fila.google_id ? await leerArchivo(token, x.fila.google_id) : null;
  let comprobado = !!enDrive && !enDrive.trashed && enDrive.md5Checksum === x.fila.md5;
  if (!comprobado) {
    const raiz = c.carpetas.informe;
    if (!raiz) throw new Error("Falta elegir la carpeta de Google Drive.");
    const deLaObra = await carpetaDeObra(db, token, raiz.id, "informe", obra);
    const carpeta = await carpetaDeObra(db, token, deLaObra, "medios", { id: null, nombre: await nombreCarpeta(db, deLaObra) });
    // El id queda anotado antes de subir, para no duplicar el archivo si algo se corta
    const id = x.fila.google_id && !enDrive && !x.fila.subido_at ? x.fila.google_id : await reservarId(token);
    await anotar(x.p.archivo_id, { google_id: id, subido_at: null });
    await subirArchivo(token, { id, nuevo: true, nombre: x.nombre, carpeta, mime: x.mime, datos: x.datos });
    const f = await leerArchivo(token, id);
    comprobado = !!f && !f.trashed && f.md5Checksum === x.fila.md5;
    if (comprobado) await anotar(x.p.archivo_id, { enlace: f!.webViewLink ?? `https://drive.google.com/file/d/${id}/view` });
  }
  if (!comprobado) throw new Error(`${x.nombre} no llegó completo a Google Drive. El original sigue en Supabase.`);
  await anotar(x.p.archivo_id, { subido_at: x.fila.subido_at ?? ahora() });
  return true;
}

async function subirAFotos({ albumes }: Lugar, token: string, lista: Listo[], anotar: Anotar, paso: Paso): Promise<Listo[]> {
  if (!lista.length) return [];
  const album = albumes.get(lista[0].p.obra_id);
  if (!album) return [];
  const aSubir = lista.filter((x) => !x.fila.google_id);
  const subidas = await paso(aSubir, async (x) => ({ p: x.p, x, clave: await subirFoto(token, x.datos, x.mime) }));
  if (subidas.length) {
    // Todas en un solo pedido: Google no acepta varios a la vez para la misma cuenta
    let creadas: Awaited<ReturnType<typeof agregarAlAlbum>>;
    try {
      creadas = await agregarAlAlbum(token, album.album_id, subidas.map(({ x, clave }) => ({ clave, nombre: x.nombre })));
    } catch (e) {
      creadas = subidas.map(() => ({ error: errorDe(e) }));
    }
    await paso(subidas.map((s, i) => ({ ...s, creada: creadas[i] })), async ({ x, creada }) => {
      if ("error" in creada) throw new Error(creada.error);
      x.fila.google_id = creada.id;
      await anotar(x.p.archivo_id, { google_id: creada.id, enlace: creada.productUrl ?? null });
      return true;
    });
  }
  return paso(lista.filter((x) => x.fila.google_id), async (x) => {
    await comprobarFoto(token, x);
    await anotar(x.p.archivo_id, { subido_at: x.fila.subido_at ?? ahora() });
    return x;
  });
}

/** Google Fotos no informa la huella del archivo: se comprueba que la foto esté y tenga las medidas del original. */
async function comprobarFoto(token: string, x: Listo) {
  const { default: sharp } = await import("sharp");
  const { width, height } = await sharp(x.datos).metadata();
  const medidas = [width, height].sort().join("x"); // puede estar acostada
  for (let n = 0; n < 4; n++) {
    if (n) await dormir(2000);
    const f = await leerFoto(token, x.fila.google_id!);
    const m = f?.mediaMetadata;
    if (!m?.width || !m.height) continue; // todavía la está procesando
    if ([Number(m.width), Number(m.height)].sort().join("x") === medidas) return;
    throw new Error(`${x.nombre} no llegó igual a Google Fotos. El original sigue en Supabase.`);
  }
  throw new Error(`Google Fotos todavía no confirmó ${x.nombre}. El original sigue en Supabase; se vuelve a probar después.`);
}

async function copiaChica(datos: Buffer) {
  const { default: sharp } = await import("sharp");
  return sharp(datos).rotate().resize({ width: LADO, height: LADO, fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" }).jpeg({ quality: 70, mozjpeg: true }).toBuffer();
}

/** Enlace al original en Google de cada foto y audio de un informe. Mostrarlos solo a administradores. */
export async function originalesDe(informeId: string): Promise<Map<string, { destino: Destino; enlace: string }>> {
  const { data } = await createAdminClient()
    .from("google_medios")
    .select("archivo_id, destino, enlace, archivos!inner(informe_id)")
    .eq("archivos.informe_id", informeId)
    .not("subido_at", "is", null)
    .not("enlace", "is", null);
  return new Map((data ?? []).map((m) => [m.archivo_id as string, { destino: m.destino as Destino, enlace: m.enlace as string }]));
}

/**
 * Contenido original de una foto que ya se mudó a Google. Null si todavía no se mudó: el original es el de Supabase.
 * Da error si Google no la entrega. No verifica permisos: hacerlo antes.
 */
export async function leerOriginal(archivoId: string): Promise<{ datos: ArrayBuffer; tipo: string } | null> {
  const { data: fila } = await createAdminClient().from("google_medios").select("destino, google_id, subido_at").eq("archivo_id", archivoId).maybeSingle();
  if (!fila?.google_id || !fila.subido_at) return null;
  const c = await leerConexion();
  if (!c?.refresh_token) throw new Error("Google no está conectado.");
  const token = await tokenDe(c);
  const res = fila.destino === "fotos" ? await descargarFoto(token, fila.google_id) : await descargarArchivo(token, fila.google_id);
  const tipo = res.headers.get("Content-Type")?.split(";")[0] ?? "image/jpeg";
  if (!tipo.startsWith("image/")) throw new Error(`Google devolvió ${tipo} en lugar de la foto.`);
  return { datos: await res.arrayBuffer(), tipo };
}
