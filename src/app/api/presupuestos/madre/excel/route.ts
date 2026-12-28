import ExcelJS from "exceljs";
import { puedeBackPresupuestos, sesionActual } from "@/lib/auth";
import { aplicarFuente } from "@/lib/presupuestos/exportar";
import { agregarHojaPreciario } from "@/lib/presupuestos/hojaPreciario";
import { cargarPlanilla } from "@/lib/presupuestos/planillaDatos";

/**
 * Descarga la planilla madre simplificada en Excel, sin macros, con el mismo formato que se importa
 * (hojas LISTA MADRE, MATERIALES POR TAREAS y PRECIARIO), así se puede editar y volver a subir.
 */
export async function GET() {
  const { supabase, perfil } = await sesionActual();
  if (!puedeBackPresupuestos(perfil)) return Response.json({ error: "No tenés permiso para modificar los precios" }, { status: 403 });

  const { rubros, consumos, materiales } = await cargarPlanilla(supabase);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("FT-LISTA MADRE", { views: [{ state: "frozen", ySplit: 2 }] });
  ws.columns = [
    { width: 6 }, { width: 70 }, { width: 9 }, { width: 4 }, { width: 16 }, { width: 4 }, { width: 16 }, { width: 4 }, { width: 16 },
  ];
  ws.getCell("B1").value = "RUBROS Y POSIBLES TAREAS DE CADA UNO DE ELLOS";
  ws.getCell("E1").value = "COSTO MATERIALES (SIN IVA)";
  ws.getCell("G1").value = "COSTO MANO DE OBRA (SIN IVA)";
  ws.getRow(2).values = ["", "", "UNIDAD", "", "PRECIO UNITARIO", "", "PRECIO UNITARIO", "", "TOTAL"];
  [1, 2].forEach((r) => (ws.getRow(r).font = { bold: true }));
  const moneda = '"$" #,##0.00';

  const titulos = new Set([1, 2]);
  for (const r of rubros) {
    const fila = ws.addRow([r.codigo, r.nombre]);
    titulos.add(fila.number);
    fila.font = { bold: true };
    fila.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9D9D9" } };
    let sub: string | null = null;
    for (const t of r.tareas) {
      if (t.subtitulo && t.subtitulo !== sub) ws.addRow(["", t.subtitulo]).font = { italic: true, bold: true };
      sub = t.subtitulo;
      const f = ws.addRow(["", t.nombre, t.unidad, "", Number(t.precio_material), "", Number(t.precio_mano_obra)]);
      f.getCell(9).value = { formula: `E${f.number}+G${f.number}` };
      [5, 7, 9].forEach((c) => (f.getCell(c).numFmt = moneda));
    }
  }

  const wm = wb.addWorksheet("BK-MATERIALES POR TAREAS", { views: [{ state: "frozen", ySplit: 4 }] });
  wm.columns = [{ width: 8 }, { width: 60 }, { width: 12 }, { width: 36 }, { width: 14 }, { width: 14 }, { width: 12 }, { width: 4 }, { width: 4 }, { width: 30 }];
  wm.getCell("A1").value = "MATERIALES POR TAREAS — consumo de materiales por unidad de cada tarea";
  wm.getRow(4).values = ["RUBRO", "TAREA", "UNIDAD TAREA", "MATERIAL", "UNIDAD MATERIAL", "CONSUMO POR UNIDAD", "DESPERDICIO", "", "", "OBSERVACIONES"];
  wm.getRow(4).font = { bold: true };
  for (const { rubro, tarea: t, consumo: c } of consumos) {
    const f = wm.addRow([
      rubro,
      t.nombre,
      t.unidad,
      c.pres_materiales?.nombre ?? "",
      c.pres_materiales?.unidad ?? "",
      Number(c.consumo),
      Number(c.desperdicio),
      "",
      "",
      c.observaciones ?? "",
    ]);
    f.getCell(7).numFmt = "0%";
  }

  aplicarFuente(ws, titulos);
  aplicarFuente(wm, new Set([1, 4]));
  agregarHojaPreciario(wb, materiales);
  const buffer = await wb.xlsx.writeBuffer();
  const fecha = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Planilla-madre-${fecha}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
