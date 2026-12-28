import { NextResponse } from "next/server";
import { sesionActual } from "@/lib/auth";
import { listaDirectorio } from "@/lib/comparativas/clickup";
import { campoDe, textosDe, type ProveedorConRubro } from "@/lib/directorio";
import { leerFichas } from "@/lib/fichas";
import { puedeEditar } from "@/lib/permisos";

export const maxDuration = 60;

/** Nombre y rubros de todo el directorio de proveedores, para el desplegable de las comparativas. Vacío si no está vinculado. */
export async function GET() {
  const { supabase, perfil } = await sesionActual();
  if (!puedeEditar(perfil, "presupuestos")) return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
  const lista = await listaDirectorio(supabase);
  if (!lista) return NextResponse.json([]);
  try {
    const { campos, fichas } = await leerFichas(lista);
    const rubro = campoDe(campos, "Rubro");
    const proveedores: ProveedorConRubro[] = fichas.map((f) => ({ nombre: f.nombre, rubros: rubro ? [...new Set(textosDe(rubro, f.valores[rubro.id]).filter(Boolean))] : [] }));
    // El directorio puede tener miles: al ir y volver entre comparativas no se lee cada vez
    return NextResponse.json(proveedores, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (e) {
    console.error("No se pudieron leer los rubros del directorio de proveedores", e);
    return NextResponse.json({ error: "ClickUp no respondió" }, { status: 502 });
  }
}
