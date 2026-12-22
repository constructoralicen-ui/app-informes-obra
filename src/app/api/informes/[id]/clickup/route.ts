import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { puedeEditarInforme } from "@/lib/auth";
import { enviarAClickUp } from "@/lib/procesar";

export const maxDuration = 120;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data: informe } = await supabase.from("informes").select("id, obra_id, tipo").eq("id", id).single();
  if (!informe) return NextResponse.json({ error: "Informe no encontrado" }, { status: 404 });
  if (!(await puedeEditarInforme(informe))) return NextResponse.json({ error: "Sin permiso" }, { status: 403 });

  const { status, ...resto } = await enviarAClickUp(id, new URL(req.url).origin);
  return NextResponse.json(resto, { status });
}
