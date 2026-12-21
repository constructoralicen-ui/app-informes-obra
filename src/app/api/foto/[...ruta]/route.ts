import sharp from "sharp";
import { createClient } from "@/lib/supabase/server";
import { ANCHOS_FOTO } from "@/lib/fotos";

// <obra>/<informe>/<archivo>: no se acepta otra cosa (ni "..")
const RUTA = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[\w-]+(\.[\w-]+)*$/i;

/** Foto de un informe, achicada para la pantalla. Solo para quien puede ver la obra (lo controla la base de datos). */
export async function GET(req: Request, ctx: RouteContext<"/api/foto/[...ruta]">) {
  const ruta = (await ctx.params).ruta.map(decodeURIComponent).join("/");
  const ancho = ANCHOS_FOTO.find((a) => String(a) === new URL(req.url).searchParams.get("w"));
  if (!RUTA.test(ruta) || !ancho) return new Response("No encontrada", { status: 404 });

  const supabase = await createClient();
  const { data: original } = await supabase.storage.from("evidencias").download(ruta);
  if (!original) return new Response("No encontrada", { status: 404, headers: { "Cache-Control": "no-store" } });

  const datos = Buffer.from(await original.arrayBuffer());
  // La ruta de cada foto no se reutiliza: el navegador la puede guardar sin volver a preguntar
  const cache = { "Cache-Control": "private, max-age=2592000, immutable" };
  try {
    const chica = await sharp(datos).rotate().resize({ width: ancho, withoutEnlargement: true }).webp({ quality: 74 }).toBuffer();
    return new Response(new Uint8Array(chica), { headers: { ...cache, "Content-Type": "image/webp" } });
  } catch {
    // Formato que no se puede achicar: va la original
    const tipo = original.type.startsWith("image/") && !original.type.includes("svg") ? original.type : "application/octet-stream";
    return new Response(new Uint8Array(datos), { headers: { ...cache, "Content-Type": tipo, "X-Content-Type-Options": "nosniff" } });
  }
}
