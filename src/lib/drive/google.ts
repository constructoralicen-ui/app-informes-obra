/** Llamadas a la API de Google Drive. No conoce la base ni los permisos de la app. */

export const PERMISO = "https://www.googleapis.com/auth/drive";
export const MIME_CARPETA = "application/vnd.google-apps.folder";
const API = "https://www.googleapis.com/drive/v3";
const SUBIDA = "https://www.googleapis.com/upload/drive/v3";
/** También funciona si la carpeta elegida está en una unidad compartida. */
const TODAS = "supportsAllDrives=true";
const CAMPOS = "id,name,mimeType,size,modifiedTime,webViewLink,md5Checksum,parents,trashed";

export interface ArchivoDrive {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  md5Checksum?: string;
  parents?: string[];
  trashed?: boolean;
}

export class ErrorDrive extends Error {
  constructor(
    public status: number,
    public motivo: string,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

const MENSAJES: Record<string, string> = {
  accessNotConfigured: "Falta habilitar la API de Google Drive en el proyecto de Google (paso 2 de la configuración).",
  SERVICE_DISABLED: "Falta habilitar la API de Google Drive en el proyecto de Google (paso 2 de la configuración).",
  storageQuotaExceeded: "No queda espacio en la cuenta de Google Drive.",
  insufficientFilePermissions: "La cuenta conectada no puede escribir en esa carpeta de Drive.",
  userRateLimitExceeded: "Google pidió bajar el ritmo. Probá de nuevo en unos minutos.",
  rateLimitExceeded: "Google pidió bajar el ritmo. Probá de nuevo en unos minutos.",
};

async function fallo(res: Response): Promise<never> {
  const j = (await res.json().catch(() => null)) as {
    error?: { message?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] };
  } | null;
  const motivo = j?.error?.details?.find((d) => d.reason)?.reason ?? j?.error?.errors?.[0]?.reason ?? String(res.status);
  throw new ErrorDrive(res.status, motivo, MENSAJES[motivo] ?? `Google Drive: ${j?.error?.message ?? `error ${res.status}`}`);
}

async function pedir(token: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, ...(init.headers as Record<string, string>) },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) await fallo(res);
  return res;
}

const json = (datos: unknown): RequestInit => ({ headers: { "Content-Type": "application/json; charset=UTF-8" }, body: JSON.stringify(datos) });

// ---------- Conexión de la cuenta ----------
export interface Claves {
  client_id: string;
  client_secret: string;
}

export function urlAutorizacion(clientId: string, volver: string, estado: string, permisos: string[]) {
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: volver,
    response_type: "code",
    scope: permisos.join(" "),
    access_type: "offline",
    prompt: "consent", // para que Google entregue siempre el permiso de larga duración
    state: estado,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function pedirToken(datos: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams(datos),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const j = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !j.access_token) throw new ErrorDrive(res.status, j.error ?? "token", `Google no aceptó la conexión: ${j.error_description ?? j.error ?? res.status}`);
  return j;
}

export const canjearCodigo = (c: Claves, codigo: string, volver: string) =>
  pedirToken({ client_id: c.client_id, client_secret: c.client_secret, code: codigo, redirect_uri: volver, grant_type: "authorization_code" });

export const renovarToken = (c: Claves, refresh: string) =>
  pedirToken({ client_id: c.client_id, client_secret: c.client_secret, refresh_token: refresh, grant_type: "refresh_token" });

export const revocar = (token: string) =>
  fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token }), signal: AbortSignal.timeout(10_000) });

export async function cuentaConectada(token: string): Promise<string | null> {
  const j = (await (await pedir(token, `${API}/about?fields=user(emailAddress)`)).json()) as { user?: { emailAddress?: string } };
  return j.user?.emailAddress ?? null;
}

// ---------- Archivos y carpetas ----------
/** Datos de un archivo o carpeta, o null si no existe (o la cuenta ya no lo ve). */
export async function leerArchivo(token: string, id: string): Promise<ArchivoDrive | null> {
  try {
    return await (await pedir(token, `${API}/files/${encodeURIComponent(id)}?${TODAS}&fields=${CAMPOS}`)).json();
  } catch (e) {
    if (e instanceof ErrorDrive && e.status === 404) return null;
    throw e;
  }
}

/** Para usar un texto dentro de una búsqueda de Drive. */
const comillas = (t: string) => `'${t.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

/** Contenido de una carpeta: primero las subcarpetas y después los archivos, por nombre. */
export async function listarCarpeta(token: string, id: string, filtro: { soloCarpetas?: boolean; nombre?: string } = {}): Promise<ArchivoDrive[]> {
  const q = [
    `${comillas(id)} in parents`,
    "trashed = false",
    ...(filtro.soloCarpetas ? [`mimeType = '${MIME_CARPETA}'`] : []),
    ...(filtro.nombre ? [`name = ${comillas(filtro.nombre)}`] : []),
  ].join(" and ");
  const lista: ArchivoDrive[] = [];
  let pagina: string | undefined;
  do {
    const p = new URLSearchParams({
      q,
      pageSize: "500",
      orderBy: "folder,name_natural",
      fields: `nextPageToken,files(${CAMPOS})`,
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
      ...(pagina ? { pageToken: pagina } : {}),
    });
    const j = (await (await pedir(token, `${API}/files?${p}`)).json()) as { files?: ArchivoDrive[]; nextPageToken?: string };
    lista.push(...(j.files ?? []));
    pagina = j.nextPageToken;
  } while (pagina && lista.length < 3000);
  return lista;
}

/** Id reservado: crear dos veces con el mismo id no duplica el archivo. */
export async function reservarId(token: string): Promise<string> {
  const j = (await (await pedir(token, `${API}/files/generateIds?count=1&space=drive`)).json()) as { ids: string[] };
  return j.ids[0];
}

export async function crearCarpeta(token: string, padre: string, nombre: string, id?: string): Promise<CarpetaCreada> {
  const datos = { name: nombre, mimeType: MIME_CARPETA, parents: [padre], ...(id ? { id } : {}) };
  return (await pedir(token, `${API}/files?${TODAS}&fields=id,name`, { method: "POST", ...json(datos) })).json();
}
type CarpetaCreada = { id: string; name: string };

/** Sube el contenido en dos pasos (sin límite de tamaño). Con `nuevo` crea el archivo; si no, reemplaza el que está. */
export async function subirArchivo(
  token: string,
  d: { id: string; nuevo: boolean; nombre?: string; carpeta: string; sacarDe?: string[]; mime: string; datos: Buffer },
): Promise<ArchivoDrive> {
  const consulta = new URLSearchParams({ uploadType: "resumable", supportsAllDrives: "true", fields: CAMPOS });
  if (!d.nuevo && d.sacarDe?.length) {
    consulta.set("addParents", d.carpeta);
    consulta.set("removeParents", d.sacarDe.join(","));
  }
  const inicio = await pedir(token, `${SUBIDA}/files${d.nuevo ? "" : `/${encodeURIComponent(d.id)}`}?${consulta}`, {
    method: d.nuevo ? "POST" : "PATCH",
    ...json({ ...(d.nombre ? { name: d.nombre } : {}), ...(d.nuevo ? { id: d.id, parents: [d.carpeta], mimeType: d.mime } : {}) }),
  });
  const destino = inicio.headers.get("location");
  if (!destino) throw new ErrorDrive(502, "subida", "Google Drive no aceptó la subida.");
  return (await pedir(token, destino, { method: "PUT", headers: { "Content-Type": d.mime }, body: new Uint8Array(d.datos) })).json();
}

export async function copiarArchivo(token: string, id: string, nombre: string, carpeta: string) {
  await pedir(token, `${API}/files/${encodeURIComponent(id)}/copy?${TODAS}&fields=id`, { method: "POST", ...json({ name: nombre, parents: [carpeta] }) });
}

export const descargarArchivo = (token: string, id: string) =>
  pedir(token, `${API}/files/${encodeURIComponent(id)}?alt=media&${TODAS}`);
