import { NextResponse, after } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { puedeEditarInforme } from "@/lib/auth";
import { documentoDe } from "@/lib/drive/documentos";
import { programarEnDrive } from "@/lib/drive/guardar";
import { programarMudanza } from "@/lib/drive/medios";
import { procesarYEnviar } from "@/lib/procesar";

export const maxDuration = 300;

/**
 * Procesa el informe con IA y lo envía solo a ClickUp.
 * Con ?fondo=1 responde enseguida y trabaja en segundo plano (informes de visita).
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  // Con el cliente del usuario: RLS confirma que puede ver el informe
  const { data: informe } = await supabase.from("informes").select("id, obra_id, tipo, tanda_id").eq("id", id).single();
  if (!informe) return NextResponse.json({ error: "Informe no encontrado" }, { status: 404 });
  if (!(await puedeEditarInforme(informe))) return NextResponse.json({ error: "Sin permiso para editar" }, { status: 403 });

  const aGoogle = () => {
    programarEnDrive(...documentoDe(informe));
    programarMudanza(id);
  };
  const origen = new URL(req.url).origin;
  if (new URL(req.url).searchParams.get("fondo") === "1") {
    await createAdminClient().from("informes").update({ estado: "procesando", error: null }).eq("id", id);
    after(() => procesarYEnviar(id, origen).then((r) => void (r.procesado.ok && aGoogle())));
    return NextResponse.json({ ok: true, enFondo: true }, { status: 202 });
  }

  const r = await procesarYEnviar(id, origen);
  if (r.procesado.ok) aGoogle();
  if (!r.procesado.ok) return NextResponse.json({ error: r.procesado.error }, { status: 500 });
  return NextResponse.json({ ok: true, tareas: r.procesado.tareas, clickup: r.clickup });
}
