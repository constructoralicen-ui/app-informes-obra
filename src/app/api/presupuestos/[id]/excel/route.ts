import { createClient } from "@/lib/supabase/server";
import { datosExportacion, nombreArchivo, presupuestoExcel, vistaDe } from "@/lib/presupuestos/exportar";

/** Presupuesto en Excel (?vista=ambos|material|mano_obra), con hoja de listado de materiales. */
export async function GET(req: Request, ctx: RouteContext<"/api/presupuestos/[id]/excel">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const d = await datosExportacion(supabase, id, vistaDe(new URL(req.url).searchParams.get("vista")));
  if (!d) return Response.json({ error: "No encontrado" }, { status: 404 });
  const archivo = `Presupuesto-${nombreArchivo(d.obra ? `${d.obra}-${d.titulo}` : d.titulo)}.xlsx`;
  return new Response(new Uint8Array(await presupuestoExcel(d)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${archivo}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
