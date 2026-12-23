import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { requerirAdmin } from "@/lib/auth";
import { direccionVuelta, leerConexion, origenApp } from "@/lib/drive/conexion";
import { urlAutorizacion } from "@/lib/drive/google";

/** Manda al administrador a Google para que autorice a la app a usar su Drive. */
export async function GET() {
  await requerirAdmin();
  const origen = await origenApp();
  const c = await leerConexion();
  if (!c?.client_id || !c.client_secret) return NextResponse.redirect(`${origen}/configuracion/google-drive`);
  const estado = randomBytes(24).toString("hex");
  const res = NextResponse.redirect(urlAutorizacion(c.client_id, direccionVuelta(origen), estado));
  res.cookies.set("drive_estado", estado, { httpOnly: true, sameSite: "lax", secure: origen.startsWith("https"), maxAge: 600, path: "/api/drive" });
  return res;
}
