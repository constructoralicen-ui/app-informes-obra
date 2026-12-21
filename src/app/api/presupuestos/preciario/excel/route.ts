import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { agregarHojaPreciario } from "@/lib/presupuestos/hojaPreciario";

/** Preciario de materiales en Excel, con el mismo formato que se importa. */
export async function GET() {
  const supabase = await createClient();
  const { data: esAdmin } = await supabase.rpc("es_admin");
  if (!esAdmin) return Response.json({ error: "Solo administradores" }, { status: 403 });
  const wb = new ExcelJS.Workbook();
  await agregarHojaPreciario(wb, supabase);
  const buffer = await wb.xlsx.writeBuffer();
  return new Response(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Preciario-materiales-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
