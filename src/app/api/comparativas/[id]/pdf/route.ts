import { createClient } from "@/lib/supabase/server";
import { archivoComparativa } from "@/lib/comparativas/exportar";

export const maxDuration = 60;

/** Comparativa en PDF. */
export async function GET(_req: Request, ctx: RouteContext<"/api/comparativas/[id]/pdf">) {
  const { id } = await ctx.params;
  const a = await archivoComparativa(await createClient(), id, "pdf");
  if (!a) return Response.json({ error: "No encontrado" }, { status: 404 });
  return new Response(new Uint8Array(a.contenido), {
    headers: {
      "Content-Type": a.mime,
      "Content-Disposition": `inline; filename="${a.nombre}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
