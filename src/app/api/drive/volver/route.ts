import { NextResponse, type NextRequest } from "next/server";
import { requerirAdmin } from "@/lib/auth";
import { direccionVuelta, guardarConexion, leerConexion, origenApp } from "@/lib/drive/conexion";
import { canjearCodigo, cuentaConectada, PERMISO } from "@/lib/drive/google";

/** Vuelta desde Google: guarda el permiso para usar Drive. */
export async function GET(req: NextRequest) {
  const { user } = await requerirAdmin();
  const origen = await origenApp();
  const volver = (aviso: string) => {
    const res = NextResponse.redirect(`${origen}/configuracion/google-drive?aviso=${aviso}`);
    res.cookies.delete({ name: "drive_estado", path: "/api/drive" });
    return res;
  };
  const p = req.nextUrl.searchParams;
  const estado = req.cookies.get("drive_estado")?.value;
  if (p.get("error")) return volver("cancelado");
  const codigo = p.get("code");
  if (!codigo || !estado || estado !== p.get("state")) return volver("vencido");
  const c = await leerConexion();
  if (!c?.client_id || !c.client_secret) return volver("vencido");
  try {
    const t = await canjearCodigo({ client_id: c.client_id, client_secret: c.client_secret }, codigo, direccionVuelta(origen));
    if (!t.scope?.split(" ").includes(PERMISO) || !t.refresh_token) return volver("sin-permiso");
    // Si falla es porque falta habilitar la API: la conexión se guarda igual y la pantalla lo avisa
    const cuenta = await cuentaConectada(t.access_token!).catch(() => null);
    await guardarConexion({
      refresh_token: t.refresh_token,
      cuenta,
      usuario_id: user.id,
      conectado_at: new Date().toISOString(),
      error: null,
      // Sin la migración 031 no está la columna
      ...(c.medios_desde ? { permisos: t.scope } : {}),
      // Con otra cuenta, las carpetas elegidas antes no sirven
      ...(cuenta && c.cuenta && cuenta !== c.cuenta ? { carpetas: {} } : {}),
    });
    return volver(cuenta ? "conectado" : "sin-api");
  } catch (e) {
    console.error("Google Drive", e);
    return volver("error");
  }
}
