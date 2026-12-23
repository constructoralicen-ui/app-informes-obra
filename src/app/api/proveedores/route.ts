import { NextResponse } from "next/server";
import { puedeBackPresupuestos, sesionActual } from "@/lib/auth";
import { listaDirectorio } from "@/lib/comparativas/clickup";
import { leerPaginaFichas } from "@/lib/fichas";

export const maxDuration = 60;

/** Una página del directorio de proveedores, leída de ClickUp en el momento. */
export async function GET(req: Request) {
  const { supabase, perfil } = await sesionActual();
  if (!puedeBackPresupuestos(perfil)) return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
  const pagina = Number(new URL(req.url).searchParams.get("pagina") ?? 0);
  if (!Number.isInteger(pagina) || pagina < 0) return NextResponse.json({ error: "Página inválida" }, { status: 400 });
  const lista = await listaDirectorio(supabase);
  if (!lista) return NextResponse.json({ error: "Falta vincular el directorio" }, { status: 409 });
  try {
    return NextResponse.json(await leerPaginaFichas(lista, pagina));
  } catch (e) {
    console.error(`No se pudo leer la página ${pagina} del directorio de proveedores`, e);
    return NextResponse.json({ error: "ClickUp no respondió" }, { status: 502 });
  }
}
