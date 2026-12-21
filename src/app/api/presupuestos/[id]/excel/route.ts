import { createClient } from "@/lib/supabase/server";
import { datosExportacion, nombreArchivo, presupuestoExcel, vistaDe } from "@/lib/presupuestos/exportar";

/** Presupuesto en Excel (?vista=ambos|material|mano_obra; ?solo=materiales deja solo el listado), con hoja de listado de materiales. */
export async function GET(req: Request, ctx: RouteContext<"/api/presupuestos/[id]/excel">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const consulta = new URL(req.url).searchParams;
  const d = await datosExportacion(supabase, id, vistaDe(consulta.get("vista")), consulta.get("solo") === "materiales");
  if (!d) return Response.json({ error: "No encontrado" }, { status: 404 });
  const archivo = `${d.soloMateriales ? "Materiales" : "Presupuesto"}-${nombreArchivo(d.obra ? `${d.obra}-${d.titulo}` : d.titulo)}.xlsx`;
  return new Response(new Uint8Array(await presupuestoExcel(d)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${archivo}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
