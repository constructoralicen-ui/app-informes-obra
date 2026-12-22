import ExcelJS from "exceljs";
import { puedeBackPresupuestos, sesionActual } from "@/lib/auth";
import { aplicarFuente } from "@/lib/presupuestos/exportar";
import { agregarHojaPreciario } from "@/lib/presupuestos/hojaPreciario";

/**
 * Descarga la planilla madre en Excel, con el mismo formato que se importa
 * (hojas LISTA MADRE, MATERIALES POR TAREAS y PRECIARIO), así se puede editar y volver a subir.
 */
export async function GET() {
  const { supabase, perfil } = await sesionActual();
  if (!puedeBackPresupuestos(perfil)) return Response.json({ error: "No tenés permiso para el back de presupuestos" }, { status: 403 });

  const todas = async <T,>(tabla: string, columnas: string, orden: string) => {
    const out: T[] = [];
    for (let desde = 0; ; desde += 1000) {
      const { data } = await supabase.from(tabla).select(columnas).order(orden).range(desde, desde + 999);
      out.push(...((data ?? []) as T[]));
      if (!data || data.length < 1000) return out;
    }
  };
  type Rubro = { id: string; codigo: string; nombre: string; activo: boolean };
  type Tarea = { id: string; rubro_id: string; subtitulo: string | null; nombre: string; unidad: string; precio_material: number; precio_mano_obra: number; activa: boolean };
  type Consumo = { tarea_id: string; consumo: number; desperdicio: number; observaciones: string | null; pres_materiales: { nombre: string; unidad: string } };
  const [rubros, tareas, consumos] = await Promise.all([
    todas<Rubro>("pres_rubros", "id, codigo, nombre, activo", "orden"),
    todas<Tarea>("pres_tareas", "id, rubro_id, subtitulo, nombre, unidad, precio_material, precio_mano_obra, activa", "orden"),
    todas<Consumo>("pres_consumos", "tarea_id, consumo, desperdicio, observaciones, pres_materiales(nombre, unidad)", "orden"),
  ]);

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
  const tareaPorId = new Map(tareas.map((t) => [t.id, t]));
  const rubroPorId = new Map(rubros.map((r) => [r.id, r]));

  const titulos = new Set([1, 2]);
  for (const r of rubros.filter((x) => x.activo)) {
    const fila = ws.addRow([r.codigo, r.nombre]);
    titulos.add(fila.number);
    fila.font = { bold: true };
    fila.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9D9D9" } };
    let sub: string | null = null;
    for (const t of tareas.filter((x) => x.rubro_id === r.id && x.activa)) {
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
  for (const c of consumos) {
    const t = tareaPorId.get(c.tarea_id);
    if (!t) continue;
    const f = wm.addRow([
      rubroPorId.get(t.rubro_id)?.codigo ?? "",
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
  await agregarHojaPreciario(wb, supabase);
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
