import ExcelJS from "exceljs";
import { puedeBackPresupuestos, sesionActual } from "@/lib/auth";
import { agregarHojaPreciario, cargarPreciario } from "@/lib/presupuestos/hojaPreciario";

/** Preciario de materiales en Excel, con el mismo formato que se importa. */
export async function GET() {
  const { supabase, perfil } = await sesionActual();
  if (!puedeBackPresupuestos(perfil)) return Response.json({ error: "No tenés permiso para modificar los precios" }, { status: 403 });
  const wb = new ExcelJS.Workbook();
  agregarHojaPreciario(wb, await cargarPreciario(supabase));
  const buffer = await wb.xlsx.writeBuffer();
  return new Response(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Preciario-materiales-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
