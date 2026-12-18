import { createClient } from "@/lib/supabase/server";
import { generarDocumento } from "@/lib/pdf-documento";
import { ETIQUETA_NIVEL, datosPdf, informesDelNivel, nivelDe, nombreArchivo, nombreNivel } from "@/lib/niveles";

export const maxDuration = 300;

/** PDF unificado de una tanda, un día o un mes de la obra (?tanda=, ?dia=, ?mes=; ?tipo=semanal para partes). */
export async function GET(req: Request, ctx: RouteContext<"/api/obras/[id]/pdf">) {
  const { id } = await ctx.params;
  const n = nivelDe(Object.fromEntries(new URL(req.url).searchParams));
  if (!n) return Response.json({ error: "Falta el nivel" }, { status: 400 });
  const supabase = await createClient();
  const { data: obra } = await supabase.from("obras").select("nombre").eq("id", id).maybeSingle();
  if (!obra) return Response.json({ error: "No encontrado" }, { status: 404 });

  const ids = await informesDelNivel(supabase, id, n);
  if (!ids.length) return Response.json({ error: "No hay informes" }, { status: 404 });
  const { data: tanda } = n.nivel === "tanda" ? await supabase.from("tandas").select("titulo").eq("id", n.valor).maybeSingle() : { data: null };
  const titulo = nombreNivel(n, tanda?.titulo);

  const pdf = await generarDocumento({ tipo: n.tipo, nivel: ETIQUETA_NIVEL[n.nivel], titulo, obra: obra.nombre, informes: await datosPdf(supabase, ids) });
  const archivo = `${n.tipo === "semanal" ? "Partes-semanales" : "Informe-visita"}-${nombreArchivo(obra.nombre)}-${nombreArchivo(n.nivel === "tanda" ? titulo : n.valor)}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${archivo}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
