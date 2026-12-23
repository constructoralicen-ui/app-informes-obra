import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/server";
import { ErrorDrive, leerArchivo, renovarToken, type ArchivoDrive } from "./google";
import type { CarpetaDrive, TipoDocumento } from "./tipos";

/** Fila única de drive_conexion. Tiene claves: no pasarla nunca al navegador. */
export interface Conexion {
  client_id: string | null;
  client_secret: string | null;
  refresh_token: string | null;
  cuenta: string | null;
  usuario_id: string | null;
  conectado_at: string | null;
  carpetas: Partial<Record<TipoDocumento, CarpetaDrive>>;
  error: string | null;
  /** Permisos que aceptó la cuenta, separados por espacios. */
  permisos?: string | null;
  /** Falta si todavía no se ejecutó la migración 031. */
  medios_desde?: string;
}

const VACIA: Conexion = {
  client_id: null,
  client_secret: null,
  refresh_token: null,
  cuenta: null,
  usuario_id: null,
  conectado_at: null,
  carpetas: {},
  error: null,
};

/** Conexión con Drive; null si todavía no se ejecutó la migración 030. */
export async function leerConexion(): Promise<Conexion | null> {
  const { data, error } = await createAdminClient().from("drive_conexion").select("*").eq("id", 1).maybeSingle<Conexion>();
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") return null;
    throw new Error(error.message);
  }
  return data ?? VACIA;
}

export async function guardarConexion(cambios: Partial<Conexion>) {
  const { error } = await createAdminClient().from("drive_conexion").upsert({ id: 1, ...cambios });
  if (error) throw new Error(error.message);
}

/** Si los documentos de ese tipo se están guardando en Drive. Si algo falla, no: la app sigue andando igual. */
export async function driveActivo(tipo: TipoDocumento) {
  try {
    const c = await leerConexion();
    return !!c?.refresh_token && !!c.carpetas[tipo];
  } catch {
    return false;
  }
}

let guardado: { refresh: string; token: string; vence: number } | null = null;

/** Permiso de corta duración para usar Drive. Se renueva solo. */
export async function tokenDe(c: Conexion): Promise<string> {
  if (!c.refresh_token || !c.client_id || !c.client_secret) throw new Error("Google Drive no está conectado.");
  if (guardado?.refresh === c.refresh_token && guardado.vence > Date.now()) return guardado.token;
  try {
    const t = await renovarToken({ client_id: c.client_id, client_secret: c.client_secret }, c.refresh_token);
    guardado = { refresh: c.refresh_token, token: t.access_token!, vence: Date.now() + ((t.expires_in ?? 3600) - 120) * 1000 };
    if (c.error) await guardarConexion({ error: null });
    return guardado.token;
  } catch (e) {
    if (e instanceof ErrorDrive && ["invalid_grant", "invalid_client", "unauthorized_client"].includes(e.motivo)) {
      const mensaje = "Google cortó la conexión. Volvé a conectar la cuenta en Configuración > Google Drive.";
      await guardarConexion({ error: mensaje });
      throw new Error(mensaje);
    }
    throw e;
  }
}

/** Dirección pública de la app, para armar la vuelta desde Google. */
export async function origenApp() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  return `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
}
export const direccionVuelta = (origen: string) => `${origen}/api/drive/volver`;

/**
 * Camino desde la carpeta raíz hasta un archivo o carpeta (los dos incluidos), o null si no está adentro.
 * Es el control que impide ver desde la app cualquier otra cosa del Drive.
 */
export async function caminoDesde(token: string, raiz: string, id: string): Promise<ArchivoDrive[] | null> {
  const camino: ArchivoDrive[] = [];
  let actual: string | undefined = id;
  for (let n = 0; actual && n < 20; n++) {
    const a: ArchivoDrive | null = await leerArchivo(token, actual);
    if (!a || a.trashed) return null;
    camino.unshift(a);
    if (actual === raiz) return camino;
    actual = a.parents?.[0];
  }
  return null;
}
