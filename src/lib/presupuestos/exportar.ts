import ExcelJS from "exceljs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { agrupar, costoMateriales, listadoMateriales, NOMBRE_VISTA, nombrePresupuesto, obraDe, totales, totalItem, type Vista } from "./calculo";
import { cargarConsumos, cargarPresupuesto } from "./datos";

export const vistaDe = (v: string | null): Vista => (v === "material" || v === "mano_obra" ? v : "ambos");

export const nombreArchivo = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "presupuesto";

/** Todo lo que hace falta para exportar un presupuesto, ya calculado. */
export async function datosExportacion(supabase: SupabaseClient, id: string, vista: Vista, soloMateriales = false) {
  const d = await cargarPresupuesto(supabase, id);
  if (!d) return null;
  const { presupuesto: p, items } = d;
  const consumos = await cargarConsumos(supabase, [...new Set(items.map((i) => i.tarea_id).filter((x): x is string => !!x))]);
  const { grupos } = agrupar(items, vista);
  return {
    titulo: nombrePresupuesto(p),
    obra: obraDe(p),
    autor: p.profiles?.nombre ?? p.profiles?.email ?? "",
    fecha: new Date(p.updated_at).toLocaleDateString("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Buenos_Aires" }),
    notas: p.notas,
    iva: p.iva,
    vista,
    nombreVista: NOMBRE_VISTA[vista],
    soloMateriales,
    grupos,
    totales: totales(items, vista, p.iva),
    materiales: listadoMateriales(items, consumos),
  };
}
export type DatosExportacion = NonNullable<Awaited<ReturnType<typeof datosExportacion>>>;

/** Arial Narrow en todo el Excel: 13 para el texto y 14 en negrita para títulos y encabezados. */
export function aplicarFuente(ws: ExcelJS.Worksheet, titulos: Set<number>) {
  ws.eachRow({ includeEmpty: true }, (row, n) => {
    const titulo = titulos.has(n);
    row.eachCell({ includeEmpty: true }, (c) => {
      c.font = { ...(c.font ?? {}), name: "Arial Narrow", size: titulo ? 14 : 13, bold: titulo || c.font?.bold };
    });
  });
}

export async function presupuestoExcel(d: DatosExportacion) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Presupuesto", { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const verMat = d.vista !== "mano_obra";
  const verMo = d.vista !== "material";
  const moneda = '"$" #,##0.00';

  const titulos = new Set<number>();
  titulos.add(ws.addRow([d.titulo]).number);
  ws.addRow([`Obra: ${d.obra ?? "—"}`]);
  ws.addRow([`Fecha: ${d.fecha}   ·   ${d.nombreVista}   ·   Precios y subtotales sin IVA`]);
  ws.addRow([]);

  const cab = ["ÍTEM", "UBICACIÓN", "TAREA", "UNIDAD", "CANTIDAD"];
  if (verMat) cab.push("P.U. MATERIALES", "SUBTOTAL MATERIALES");
  if (verMo) cab.push("P.U. MANO DE OBRA", "SUBTOTAL MANO DE OBRA");
  cab.push("TOTAL", "INCIDENCIA");
  const fCab = ws.addRow(cab);
  titulos.add(fCab.number);
  fCab.font = { bold: true, color: { argb: "FFFFFFFF" } };
  fCab.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2B4164" } }));
  ws.columns = cab.map((h) => ({ width: h === "TAREA" ? 70 : h === "UBICACIÓN" ? 20 : h.startsWith("SUBTOTAL") || h === "TOTAL" ? 22 : 17 }));
  const nTotal = cab.indexOf("TOTAL") + 1;

  for (const g of d.grupos) {
    const fr = ws.addRow([g.codigo, "", g.nombre]);
    fr.getCell(nTotal).value = g.subtotal;
    fr.getCell(nTotal).numFmt = moneda;
    fr.getCell(nTotal + 1).value = g.incidencia;
    fr.getCell(nTotal + 1).numFmt = "0.0%";
    titulos.add(fr.number);
    fr.eachCell({ includeEmpty: true }, (c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE6EAF0" } }));
    for (const it of g.items) {
      const fila: (string | number | null)[] = [it.codigo, it.ubicacion || "", it.nombre, it.unidad, it.cantidad];
      if (verMat) fila.push(it.precio_material, Number(it.cantidad ?? 0) * it.precio_material);
      if (verMo) fila.push(it.precio_mano_obra, Number(it.cantidad ?? 0) * it.precio_mano_obra);
      fila.push(totalItem(it, d.vista));
      const f = ws.addRow(fila);
      for (let c = 6; c <= nTotal; c++) f.getCell(c).numFmt = moneda;
    }
  }
  ws.addRow([]);
  const pie = (texto: string, valor: number, negrita = false) => {
    const f = ws.addRow([]);
    f.getCell(nTotal - 1).value = texto;
    f.getCell(nTotal).value = valor;
    f.getCell(nTotal).numFmt = moneda;
    if (negrita) titulos.add(f.number);
  };
  pie("SUBTOTAL SIN IVA", d.totales.neto, true);
  pie(`IVA ${(d.iva * 100).toLocaleString("es-AR")} %`, d.totales.iva);
  pie("PRESUPUESTO TOTAL + IVA", d.totales.total, true);
  if (d.notas) {
    ws.addRow([]);
    ws.addRow(["Notas:", "", d.notas]);
  }

  if (d.soloMateriales) wb.removeWorksheet(ws.id);
  const wm = wb.addWorksheet("Listado de materiales");
  wm.columns = [
    { header: "MATERIAL", width: 50 },
    { header: "UNIDAD", width: 12 },
    { header: "CANTIDAD CALCULADA", width: 24 },
    { header: "CANTIDAD A COMPRAR", width: 24 },
    { header: "PRECIO UNIT. SIN IVA", width: 24 },
    { header: "SUBTOTAL SIN IVA", width: 22 },
  ];
  d.materiales.forEach((m) => {
    const f = wm.addRow([m.material, m.unidad, Math.round(m.calculada * 1000) / 1000, m.comprar, m.precio, m.subtotal]);
    [5, 6].forEach((c) => (f.getCell(c).numFmt = moneda));
  });
  const titulosMat = new Set([1]);
  if (d.materiales.length) {
    const f = wm.addRow(["COSTO ESTIMADO DE MATERIALES (SIN IVA)", "", "", "", "", costoMateriales(d.materiales).total]);
    f.getCell(6).numFmt = moneda;
    titulosMat.add(f.number);
  }
  aplicarFuente(ws, titulos);
  aplicarFuente(wm, titulosMat);

  return Buffer.from(await wb.xlsx.writeBuffer());
}
