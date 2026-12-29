import { createClient } from "@/lib/supabase/server";
import { leerOriginal } from "@/lib/drive/medios";

export const maxDuration = 60;

/**
 * Foto original de un informe o parte. Si ya se mudó a Google se trae de ahí; si Google no responde va la copia de la app,
 * avisando con X-Copia. Solo para quien puede ver el informe (lo controla la base de datos).
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/informes/[id]/fotos/[foto]">) {
  const { id, foto } = await ctx.params;
  const supabase = await createClient();
  const { data: archivo } = await supabase.from("archivos").select("id, storage_path").eq("id", foto).eq("informe_id", id).eq("tipo", "foto").maybeSingle();
  if (!archivo) return Response.json({ error: "No encontrada" }, { status: 404 });

  const responder = (datos: ArrayBuffer, tipo: string, copia: boolean) =>
    new Response(datos, {
      headers: {
        "Content-Type": /^image\/(jpeg|png|webp|gif)$/.test(tipo) ? tipo : "image/jpeg",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        ...(copia && { "X-Copia": "1" }),
      },
    });
  let copia = false;
  try {
    const original = await leerOriginal(archivo.id);
    if (original) return responder(original.datos, original.tipo, false);
  } catch (e) {
    console.error("Foto original", archivo.id, e);
    copia = true;
  }
  const { data: guardada } = await supabase.storage.from("evidencias").download(archivo.storage_path);
  if (!guardada) return Response.json({ error: "No se pudo leer la foto" }, { status: 502 });
  return responder(await guardada.arrayBuffer(), guardada.type, copia);
}
