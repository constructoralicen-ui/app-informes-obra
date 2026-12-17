import { NextResponse } from "next/server";
import { firmaValida, sincronizarDesdeClickUp } from "@/lib/sincronizar";

export const maxDuration = 60;

/** ClickUp avisa acá cuando cambia una tarea; traemos los datos y los guardamos en la app. */
export async function POST(req: Request) {
  const cuerpo = await req.text();
  if (!(await firmaValida(cuerpo, req.headers.get("x-signature")))) {
    return NextResponse.json({ error: "Firma inválida" }, { status: 401 });
  }
  let evento: { event?: string; task_id?: string };
  try {
    evento = JSON.parse(cuerpo);
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }
  if (!evento.task_id || !evento.event) return NextResponse.json({ ok: true });
  try {
    const r = await sincronizarDesdeClickUp(evento.task_id, evento.event);
    return NextResponse.json({ ok: true, resultado: r });
  } catch (e) {
    // Respondemos 200 igual para que ClickUp no desactive el webhook por errores puntuales
    console.error("Webhook ClickUp", e);
    return NextResponse.json({ ok: false });
  }
}
