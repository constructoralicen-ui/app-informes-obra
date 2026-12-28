import { readFile } from "node:fs/promises";
import path from "node:path";
import { puedeBackPresupuestos, sesionActual } from "@/lib/auth";
import { cargarPlanilla } from "@/lib/presupuestos/planillaDatos";
import { armarPlanillaConMacros } from "@/lib/presupuestos/planillaMacros";

/** Descarga la planilla madre con las hojas, fórmulas y macros del Excel original y los precios actuales de la app. */
export async function GET() {
  const { supabase, perfil } = await sesionActual();
  if (!puedeBackPresupuestos(perfil)) return Response.json({ error: "No tenés permiso para modificar los precios" }, { status: 403 });

  const [molde, datos] = await Promise.all([
    readFile(path.join(process.cwd(), "src/lib/presupuestos/molde/planilla-madre.xlsm")),
    cargarPlanilla(supabase),
  ]);
  const archivo = await armarPlanillaConMacros(molde, datos);
  const fecha = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(archivo), {
    headers: {
      "Content-Type": "application/vnd.ms-excel.sheet.macroEnabled.12",
      "Content-Disposition": `attachment; filename="Planilla-madre-con-macros-${fecha}.xlsm"`,
      "Cache-Control": "private, no-store",
    },
  });
}
