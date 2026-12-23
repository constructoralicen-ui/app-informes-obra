import ExcelJS from "exceljs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aplicarFuente, nombreArchivo } from "@/lib/presupuestos/exportar";
import {
  FILAS_CONDICIONES,
  nombreProveedor,
  precioTotal,
  proveedoresCargados,
  textoTotalConIva,
  totalesDe,
  type Proveedor,
  type TareaComparada,
  type TotalProveedor,
} from "./calculo";
import { cargarComparativa } from "./datos";
import { comparativaPdf } from "./pdf";

export interface DatosExportacion {
  nombre: string;
  obra: string | null;
  fecha: string;
  observaciones: string | null;
  proveedores: (Proveedor & { titulo: string; ganador: boolean; totales: TotalProveedor })[];
  tareas: TareaComparada[];
  textoTotal: string;
}

export interface ArchivoComparativa {
  /** Nombre del archivo, con extensión. */
  nombre: string;
  mime: string;
  contenido: Buffer;
  obra_id: string | null;
  obra: string | null;
}

const MIME = { excel: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pdf: "application/pdf" };

/** Archivo de una comparativa (lee con los permisos del cliente), o null si no existe. conLicen: false deja afuera "Precios Licen". */
export async function archivoComparativa(
  supabase: SupabaseClient,
  id: string,
  formato: "excel" | "pdf",
  { conLicen = true }: { conLicen?: boolean } = {},
): Promise<ArchivoComparativa | null> {
  const r = await cargarComparativa(supabase, id);
  if (!r) return null;
  const { comparativa: c } = r;
  const tareas = r.tareas.filter((t) => t.nombre.trim());
  const cargados = proveedoresCargados(c.proveedores, tareas).filter((p) => conLicen || !p.licen);
  const d: DatosExportacion = {
    nombre: c.nombre,
    obra: c.obras?.nombre ?? null,
    fecha: c.fecha.split("-").reverse().join("/"),
    observaciones: c.observaciones,
    proveedores: cargados.map((p) => ({
      ...p,
      titulo: nombreProveedor(p, c.proveedores.indexOf(p)),
      ganador: p.id === c.ganador_id,
      totales: totalesDe(tareas, p),
    })),
    tareas,
    textoTotal: textoTotalConIva(cargados),
  };
  return {
    nombre: `${nombreArchivo(d.obra ? `${d.obra}-${d.nombre}` : d.nombre)}.${formato === "excel" ? "xlsx" : "pdf"}`,
    mime: MIME[formato],
    contenido: formato === "excel" ? await comparativaExcel(d) : await comparativaPdf(d),
    obra_id: c.obra_id,
    obra: d.obra,
  };
}

const RELLENO = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const AZUL = "FF2B4164";
const CLARO = "FFE6EAF0";
const GANADOR = "FFD9F2E3";

/** Excel con la estructura y las fórmulas de la planilla de comparativas (se puede seguir editando). */
async function comparativaExcel(d: DatosExportacion) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("COMPARATIVA PTOS", { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 }, views: [{ state: "frozen", xSplit: 2, ySplit: 3 }] });
  const moneda = '"$" #,##0.00';
  const letra = (n: number) => ws.getColumn(n).letter;
  // B tareas, C unidad, D cantidad; después dos columnas por proveedor separadas por una angosta, como en la planilla
  const col = (i: number) => 6 + i * 3;
  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = 70;
  ws.getColumn(3).width = 10;
  ws.getColumn(4).width = 14;
  ws.getColumn(5).width = 2;

  ws.getCell("B1").value = `COMPARATIVA: ${d.nombre.replace(/^comparativa\s*:?\s*/i, "")}`;
  ws.getCell("B2").value = `OBRA: ${d.obra ?? ""}`;
  ws.getCell("C2").value = `FECHA: ${d.fecha}`;
  ws.mergeCells("C2:D2");
  ["TAREAS", "U", "CANTIDAD"].forEach((t, i) => (ws.getCell(3, 2 + i).value = t));

  const primera = 4;
  const ultima = primera + Math.max(1, d.tareas.length) - 1;
  d.tareas.forEach((t, i) => {
    const f = primera + i;
    ws.getCell(f, 1).value = i + 1;
    ws.getCell(f, 2).value = t.nombre;
    ws.getCell(f, 2).alignment = { wrapText: true, vertical: "top" };
    ws.getCell(f, 3).value = t.unidad;
    ws.getCell(f, 4).value = t.cantidad;
  });
  const fIva = ultima + 2;
  const fCond = fIva + 1;
  const fNeto = fCond + FILAS_CONDICIONES.length + 1;
  const fTotal = fNeto + 1;
  ws.getCell(fIva, 2).value = "IVA";
  FILAS_CONDICIONES.forEach((c, i) => (ws.getCell(fCond + i, 2).value = c.texto));
  ws.getCell(fNeto, 2).value = "TOTAL SIN IMPUESTOS";
  ws.getCell(fTotal, 2).value = d.textoTotal;

  d.proveedores.forEach((p, i) => {
    const u = col(i);
    const t = u + 1;
    ws.getColumn(u).width = 20;
    ws.getColumn(t).width = 20;
    ws.getColumn(t + 1).width = 2;
    ws.mergeCells(2, u, 2, t);
    ws.getCell(2, u).value = p.titulo + (p.ganador ? " (GANADOR)" : "");
    ws.getCell(2, u).alignment = { horizontal: "center" };
    ws.getCell(3, u).value = "PRECIO UNITARIO";
    ws.getCell(3, t).value = "PRECIO TOTAL";
    d.tareas.forEach((x, n) => {
      const f = primera + n;
      ws.getCell(f, u).value = x.precios[p.id] ?? null;
      ws.getCell(f, t).value = { formula: `${letra(u)}${f}*$D${f}`, result: precioTotal(x, p.id) };
      [u, t].forEach((c) => (ws.getCell(f, c).numFmt = moneda));
    });
    ws.getCell(fIva, t).value = p.iva;
    ws.getCell(fIva, t).numFmt = "0.0%";
    FILAS_CONDICIONES.forEach((c, n) => {
      ws.mergeCells(fCond + n, u, fCond + n, t);
      ws.getCell(fCond + n, u).value = p[c.clave] || null;
      ws.getCell(fCond + n, u).alignment = { horizontal: "right", wrapText: true };
    });
    ws.getCell(fNeto, t).value = { formula: `SUM(${letra(t)}${primera}:${letra(t)}${ultima})`, result: p.totales.neto };
    ws.getCell(fTotal, t).value = { formula: `${letra(t)}${fNeto}*(1+${letra(t)}${fIva})`, result: p.totales.total };
    [fNeto, fTotal].forEach((f) => (ws.getCell(f, t).numFmt = moneda));
  });

  const fin = Math.max(4, ...d.proveedores.map((_, i) => col(i) + 1));
  for (const f of [3, fNeto, fTotal])
    for (let c = 1; c <= fin; c++) {
      ws.getCell(f, c).fill = RELLENO(f === 3 ? AZUL : CLARO);
      if (f === 3) ws.getCell(f, c).font = { color: { argb: "FFFFFFFF" } };
    }
  d.proveedores.forEach((p, i) => {
    if (p.ganador) for (const f of [2, fNeto, fTotal]) [0, 1].forEach((x) => (ws.getCell(f, col(i) + x).fill = RELLENO(GANADOR)));
  });

  const fObs = fTotal + 2;
  const ganador = d.proveedores.find((p) => p.ganador);
  if (ganador) ws.getCell(fObs, 2).value = `PROVEEDOR GANADOR: ${ganador.titulo}`;
  if (d.observaciones) {
    ws.getCell(fObs + 1, 2).value = "OBSERVACIONES";
    ws.mergeCells(fObs + 2, 2, fObs + 2, fin);
    ws.getCell(fObs + 2, 2).value = d.observaciones;
    ws.getCell(fObs + 2, 2).alignment = { wrapText: true, vertical: "top" };
    ws.getRow(fObs + 2).height = 18 * Math.max(1, d.observaciones.split("\n").reduce((a, l) => a + Math.ceil((l.length + 1) / 130), 0));
  }
  aplicarFuente(ws, new Set([1, 2, 3, fNeto, fTotal, fObs, fObs + 1]));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
