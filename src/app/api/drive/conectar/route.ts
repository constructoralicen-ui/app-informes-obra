import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { requerirAdmin } from "@/lib/auth";
import { direccionVuelta, leerConexion, origenApp } from "@/lib/drive/conexion";
import { PERMISO_RENOMBRAR, PERMISOS_FOTOS } from "@/lib/drive/fotos";
import { PERMISO, urlAutorizacion } from "@/lib/drive/google";

/** Manda al administrador a Google para que autorice a la app a usar su Drive y su Google Fotos. */
export async function GET(req: Request) {
  await requerirAdmin();
  const origen = await origenApp();
  const c = await leerConexion();
  if (!c?.client_id || !c.client_secret) return NextResponse.redirect(`${origen}/configuracion/google-drive`);
  const estado = randomBytes(24).toString("hex");
  // Si Google no deja pedir el permiso de Fotos, igual se puede conectar solo Drive
  const permisos = new URL(req.url).searchParams.has("solo-drive") ? [PERMISO] : [PERMISO, ...PERMISOS_FOTOS, PERMISO_RENOMBRAR];
  const res = NextResponse.redirect(urlAutorizacion(c.client_id, direccionVuelta(origen), estado, permisos));
  res.cookies.set("drive_estado", estado, { httpOnly: true, sameSite: "lax", secure: origen.startsWith("https"), maxAge: 600, path: "/api/drive" });
  return res;
}
