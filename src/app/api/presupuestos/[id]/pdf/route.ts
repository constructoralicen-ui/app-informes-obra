import { createClient } from "@/lib/supabase/server";
import { datosExportacion, nombreArchivo, vistaDe } from "@/lib/presupuestos/exportar";
import { presupuestoPdf } from "@/lib/presupuestos/pdf";

export const maxDuration = 60;

/** Presupuesto en PDF (?vista=ambos|material|mano_obra), con el listado de materiales al final. */
export async function GET(req: Request, ctx: RouteContext<"/api/presupuestos/[id]/pdf">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const d = await datosExportacion(supabase, id, vistaDe(new URL(req.url).searchParams.get("vista")));
  if (!d) return Response.json({ error: "No encontrado" }, { status: 404 });
  const archivo = `Presupuesto-${nombreArchivo(d.obra ? `${d.obra}-${d.titulo}` : d.titulo)}.pdf`;
  return new Response(new Uint8Array(await presupuestoPdf(d)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${archivo}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
