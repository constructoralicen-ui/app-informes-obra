import { createClient } from "@/lib/supabase/server";
import { nombreArchivo } from "@/lib/niveles";

/** Obra y fotos de un informe o parte, para compartirlas. Solo para quien lo puede ver (lo controla la base de datos). */
export async function GET(_req: Request, ctx: RouteContext<"/api/informes/[id]/fotos">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const [{ data: informe }, { data: fotos, error }] = await Promise.all([
    supabase.from("informes").select("titulo, obras(nombre)").eq("id", id).maybeSingle(),
    supabase.from("archivos").select("id").eq("informe_id", id).eq("tipo", "foto").order("created_at"),
  ]);
  if (!informe) return Response.json({ error: "No encontrado" }, { status: 404 });
  if (error) return Response.json({ error: "No se pudieron leer las fotos" }, { status: 500 });
  const obra = (informe.obras as unknown as { nombre: string } | null)?.nombre ?? "";
  const base = obra ? `${nombreArchivo(obra)}-foto` : "foto";
  return Response.json(
    { obra, titulo: informe.titulo ?? "Parte semanal", fotos: fotos.map((f, i) => ({ id: f.id, nombre: `${base}-${String(i + 1).padStart(2, "0")}` })) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
