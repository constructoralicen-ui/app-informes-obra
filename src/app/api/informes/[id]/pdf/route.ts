import { createClient } from "@/lib/supabase/server";
import { generarPdf } from "@/lib/pdf";
import { tipoDe } from "@/lib/tipoInforme";
import type { ContenidoInforme, Tarea } from "@/lib/tipos";

export const maxDuration = 60;

const nombreArchivo = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 80) || "informe";

/** PDF del informe o parte semanal. Solo para quien puede ver la obra (lo controla la base de datos). */
export async function GET(_req: Request, ctx: RouteContext<"/api/informes/[id]/pdf">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: informe } = await supabase
    .from("informes")
    .select("id, titulo, tipo, contenido, created_at, obras(nombre), profiles(nombre, email)")
    .eq("id", id)
    .maybeSingle();
  if (!informe) return Response.json({ error: "No encontrado" }, { status: 404 });

  const [{ data: tareas }, { data: archivos }] = await Promise.all([
    supabase.from("tareas").select("*").eq("informe_id", id).order("created_at").returns<Tarea[]>(),
    supabase.from("archivos").select("storage_path, mime").eq("informe_id", id).eq("tipo", "foto").order("created_at"),
  ]);
  const fotos = await Promise.all(
    (archivos ?? []).map(async (a) => {
      const { data } = await supabase.storage.from("evidencias").download(a.storage_path);
      if (!data) return null;
      const formato: "jpg" | "png" = a.mime === "image/png" ? "png" : "jpg";
      return { data: Buffer.from(await data.arrayBuffer()), format: formato };
    }),
  );

  const tipo = tipoDe(informe.tipo);
  const c = informe.contenido as ContenidoInforme | null;
  const obra = (informe.obras as unknown as { nombre: string } | null)?.nombre ?? "";
  const autor = informe.profiles as unknown as { nombre: string | null; email: string } | null;
  const fecha = new Date(informe.created_at).toLocaleDateString("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Buenos_Aires" });
  const titulo = informe.titulo ?? c?.titulo ?? (tipo === "semanal" ? "Parte semanal" : "Informe de visita");

  const pdf = await generarPdf({
    tipo,
    titulo,
    obra,
    fecha,
    autor: autor?.nombre ?? autor?.email ?? "",
    contenido: c,
    tareas: tareas ?? [],
    fotos: fotos.filter((f) => f !== null),
  });
  const archivo = `${tipo === "semanal" ? "Parte-semanal" : "Informe-visita"}-${nombreArchivo(obra)}-${new Date(informe.created_at).toISOString().slice(0, 10)}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${archivo}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
