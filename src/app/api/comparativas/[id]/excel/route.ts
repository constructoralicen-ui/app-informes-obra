import { createClient } from "@/lib/supabase/server";
import { archivoComparativa } from "@/lib/comparativas/exportar";

export const maxDuration = 60;

/** Comparativa en Excel. */
export async function GET(_req: Request, ctx: RouteContext<"/api/comparativas/[id]/excel">) {
  const { id } = await ctx.params;
  const a = await archivoComparativa(await createClient(), id, "excel");
  if (!a) return Response.json({ error: "No encontrado" }, { status: 404 });
  return new Response(new Uint8Array(a.contenido), {
    headers: {
      "Content-Type": a.mime,
      "Content-Disposition": `attachment; filename="${a.nombre}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
