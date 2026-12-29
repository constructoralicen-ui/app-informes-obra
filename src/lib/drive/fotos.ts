import { ErrorDrive } from "./google";

/**
 * Llamadas a la API de Google Fotos. Google solo deja usar los álbumes y las fotos que creó la propia app,
 * y no permite borrar nada.
 */
export const PERMISOS_FOTOS = [
  "https://www.googleapis.com/auth/photoslibrary.appendonly",
  "https://www.googleapis.com/auth/photoslibrary.readonly.appcreateddata",
];
/** Cambiar el nombre de los álbumes. No es imprescindible: quien conectó la cuenta antes de sumarlo puede no tenerlo. */
export const PERMISO_RENOMBRAR = "https://www.googleapis.com/auth/photoslibrary.edit.appcreateddata";
export const permiteRenombrar = (permisos: string | null | undefined) => !!permisos?.split(" ").includes(PERMISO_RENOMBRAR);
export const permiteFotos = (permisos: string | null | undefined) => PERMISOS_FOTOS.every((p) => permisos?.split(" ").includes(p));

const API = "https://photoslibrary.googleapis.com/v1";
/** Google pide esperar al menos 30 segundos cuando avisa que vamos muy rápido. */
const PAUSA = 30_000;
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface AlbumGoogle {
  id: string;
  title?: string;
  productUrl?: string;
}
export interface FotoGoogle {
  id: string;
  productUrl?: string;
  /** Dirección para bajarla. Vence en una hora. */
  baseUrl?: string;
  mediaMetadata?: { width?: string; height?: string };
}

async function fallo(res: Response): Promise<never> {
  const j = (await res.json().catch(() => null)) as { error?: { message?: string; details?: { reason?: string }[] } } | null;
  const motivo = j?.error?.details?.find((d) => d.reason)?.reason ?? String(res.status);
  const texto = j?.error?.message ?? `error ${res.status}`;
  const mensaje =
    motivo === "SERVICE_DISABLED"
      ? "Falta habilitar la API de Google Fotos en el proyecto de Google (paso 3 de la configuración)."
      : motivo === "ACCESS_TOKEN_SCOPE_INSUFFICIENT"
        ? "Falta el permiso de Google Fotos: volvé a conectar la cuenta y aceptalo."
        : res.status === 429
          ? "Google Fotos pidió bajar el ritmo. Probá de nuevo en unos minutos."
          : `Google Fotos: ${texto}`;
  throw new ErrorDrive(res.status, motivo, mensaje);
}

async function pedir(token: string, camino: string, init: RequestInit = {}) {
  for (let intento = 0; ; intento++) {
    const res = await fetch(`${API}/${camino}`, {
      ...init,
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, ...(init.headers as Record<string, string>) },
      signal: AbortSignal.timeout(60_000),
    });
    if (res.ok) return res;
    if (intento || (res.status !== 429 && res.status < 500)) await fallo(res);
    await dormir(res.status === 429 ? PAUSA : 2000);
  }
}

const json = (datos: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) });

export const crearAlbum = async (token: string, titulo: string): Promise<AlbumGoogle> =>
  (await pedir(token, "albums", json({ album: { title: titulo.slice(0, 500) } }))).json();

export const renombrarAlbum = (token: string, id: string, titulo: string) =>
  pedir(token, `albums/${encodeURIComponent(id)}?updateMask=title`, { ...json({ title: titulo.slice(0, 500) }), method: "PATCH" });

/** Sube el contenido de una foto. Devuelve la clave con la que después se agrega al álbum. */
export const subirFoto = async (token: string, datos: Buffer, mime: string) =>
  (
    await pedir(token, "uploads", {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", "X-Goog-Upload-Content-Type": mime, "X-Goog-Upload-Protocol": "raw" },
      body: new Uint8Array(datos),
    })
  ).text();

/**
 * Agrega al álbum fotos ya subidas (hasta 50), en orden. Subir otra vez la misma foto no la duplica: Google devuelve la que estaba.
 * Devuelve, para cada una, la foto creada o el error.
 */
export async function agregarAlAlbum(
  token: string,
  albumId: string,
  fotos: { clave: string; nombre: string }[],
): Promise<(FotoGoogle | { error: string })[]> {
  const j = (await (
    await pedir(
      token,
      "mediaItems:batchCreate",
      json({
        albumId,
        newMediaItems: fotos.map((f) => ({ simpleMediaItem: { uploadToken: f.clave, fileName: f.nombre } })),
      }),
    )
  ).json()) as { newMediaItemResults?: { uploadToken: string; status?: { code?: number; message?: string }; mediaItem?: FotoGoogle }[] };
  return fotos.map((f) => {
    const r = j.newMediaItemResults?.find((x) => x.uploadToken === f.clave);
    return r?.mediaItem?.id && !r.status?.code ? r.mediaItem : { error: `Google Fotos no aceptó ${f.nombre}: ${r?.status?.message ?? "sin respuesta"}` };
  });
}

/** Una foto subida por la app, o null si ya no está. */
export async function leerFoto(token: string, id: string): Promise<FotoGoogle | null> {
  try {
    return await (await pedir(token, `mediaItems/${encodeURIComponent(id)}`)).json();
  } catch (e) {
    if (e instanceof ErrorDrive && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
}

/** Baja una foto subida por la app, en su tamaño original. */
export async function descargarFoto(token: string, id: string): Promise<Response> {
  const foto = await leerFoto(token, id);
  if (!foto?.baseUrl) throw new ErrorDrive(404, "notFound", "La foto ya no está en Google Fotos.");
  const res = await fetch(`${foto.baseUrl}=d`, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new ErrorDrive(res.status, String(res.status), `Google Fotos no entregó la foto (error ${res.status}).`);
  return res;
}
