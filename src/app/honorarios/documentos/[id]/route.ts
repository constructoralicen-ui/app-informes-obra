import { requerirAdmin } from "@/lib/auth";
import { BUCKET, MIME } from "../../_lib/exportar";

/** Descarga un archivo guardado. */
export async function GET(_: Request, ctx: RouteContext<"/honorarios/documentos/[id]">) {
  const { id } = await ctx.params;
  const { supabase } = await requerirAdmin();
  const { data: d } = await supabase.from("hon_documentos").select("nombre, formato, ruta").eq("id", id).maybeSingle<{ nombre: string; formato: keyof typeof MIME; ruta: string }>();
  const { data: archivo } = d ? await supabase.storage.from(BUCKET).download(d.ruta) : { data: null };
  if (!d || !archivo) return Response.json({ error: "No encontrado" }, { status: 404 });
  return new Response(archivo, {
    headers: {
      "Content-Type": MIME[d.formato],
      "Content-Disposition": `${d.formato === "pdf" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(d.nombre)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
