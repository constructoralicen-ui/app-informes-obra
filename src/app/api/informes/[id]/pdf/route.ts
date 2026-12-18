import { createClient } from "@/lib/supabase/server";
import { generarDocumento } from "@/lib/pdf-documento";
import { datosPdf, nombreArchivo } from "@/lib/niveles";

export const maxDuration = 60;

/** PDF del informe o parte semanal. Solo para quien puede ver la obra (lo controla la base de datos). */
export async function GET(_req: Request, ctx: RouteContext<"/api/informes/[id]/pdf">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: informe } = await supabase.from("informes").select("created_at").eq("id", id).maybeSingle();
  if (!informe) return Response.json({ error: "No encontrado" }, { status: 404 });
  const [d] = await datosPdf(supabase, [id]);
  const pdf = await generarDocumento({ tipo: d.tipo, titulo: d.titulo, obra: d.obra, informes: [d] });
  const archivo = `${nombreArchivo(d.titulo)}-${nombreArchivo(d.obra)}-${new Date(informe.created_at).toISOString().slice(0, 10)}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${archivo}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
