import { requerirAdmin } from "@/lib/auth";
import { caminoDesde, leerConexion, tokenDe } from "@/lib/drive/conexion";
import { descargarArchivo } from "@/lib/drive/google";

export const maxDuration = 60;

/** Lo que el navegador puede mostrar sin riesgo; el resto se descarga. */
const SE_VE = /^(application\/pdf|image\/(png|jpe?g|gif|webp))$/;

/** Archivo de una de las carpetas de Drive elegidas. Solo administradores. */
export async function GET(_req: Request, ctx: RouteContext<"/api/drive/archivo/[id]">) {
  await requerirAdmin();
  const { id } = await ctx.params;
  const no = (error: string, status: number) => Response.json({ error }, { status });
  const c = await leerConexion();
  if (!c?.refresh_token) return no("Google Drive no está conectado", 404);
  try {
    const token = await tokenDe(c);
    const caminos = await Promise.all(Object.values(c.carpetas).map((r) => caminoDesde(token, r.id, id)));
    const archivo = caminos.find((x) => x)?.at(-1);
    if (!archivo) return no("No encontrado", 404);
    if (archivo.mimeType.startsWith("application/vnd.google-apps.")) return no("Los documentos de Google se abren desde Drive", 400);
    const res = await descargarArchivo(token, id);
    return new Response(res.body, {
      headers: {
        "Content-Type": archivo.mimeType,
        "Content-Disposition": `${SE_VE.test(archivo.mimeType) ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(archivo.name)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return no(e instanceof Error ? e.message : "No se pudo leer el archivo", 502);
  }
}
