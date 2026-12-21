import ExcelJS from "exceljs";
import { puedeBackPresupuestos, sesionActual } from "@/lib/auth";
import { aplicarFuente } from "@/lib/presupuestos/exportar";
import { todasLasFilas } from "@/lib/presupuestos/datos";

/** Preciario de materiales en Excel, con el mismo formato que se importa. */
export async function GET() {
  const { supabase, perfil } = await sesionActual();
  if (!puedeBackPresupuestos(perfil)) return Response.json({ error: "No tenés permiso para el back de presupuestos" }, { status: 403 });
  const materiales = await todasLasFilas<{ codigo: string | null; nombre: string; unidad: string; precio: number | null; proveedor: string | null }>((a, b) =>
    supabase.from("pres_materiales").select("codigo, nombre, unidad, precio, proveedor").order("nombre").range(a, b),
  );
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("PRECIARIO", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "CÓDIGO", width: 12 },
    { header: "MATERIAL", width: 55 },
    { header: "UNIDAD", width: 12 },
    { header: "PRECIO", width: 18 },
    { header: "PROVEEDOR", width: 28 },
  ];
  for (const m of materiales) {
    const f = ws.addRow([m.codigo ?? "", m.nombre, m.unidad, m.precio == null ? null : Number(m.precio), m.proveedor ?? ""]);
    f.getCell(4).numFmt = '"$" #,##0.00';
  }
  aplicarFuente(ws, new Set([1]));
  const buffer = await wb.xlsx.writeBuffer();
  return new Response(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Preciario-materiales-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
