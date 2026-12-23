import { createClient } from "@/lib/supabase/server";
import { archivoComparativa } from "@/lib/comparativas/exportar";

export const maxDuration = 60;

/** Comparativa en Excel (?licen=no deja afuera la columna Precios Licen, para compartirla con un proveedor). */
export async function GET(req: Request, ctx: RouteContext<"/api/comparativas/[id]/excel">) {
  const { id } = await ctx.params;
  const conLicen = new URL(req.url).searchParams.get("licen") !== "no";
  const a = await archivoComparativa(await createClient(), id, "excel", { conLicen });
  if (!a) return Response.json({ error: "No encontrado" }, { status: 404 });
  return new Response(new Uint8Array(a.contenido), {
    headers: {
      "Content-Type": a.mime,
      "Content-Disposition": `attachment; filename="${a.nombre}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
