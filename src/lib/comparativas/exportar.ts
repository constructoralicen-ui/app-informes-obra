import ExcelJS from "exceljs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { nombreArchivo } from "@/lib/presupuestos/exportar";
import {
  COSTO_FINAL,
  FILAS_CONDICIONES,
  generalesDe,
  nombreProveedor,
  numeroAnticipo,
  observacionesDe,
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
  rubro: string;
  subobra: string;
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

/** Archivo de una comparativa (lee con los permisos del cliente), o null si no existe. */
export async function archivoComparativa(
  supabase: SupabaseClient,
  id: string,
  formato: "excel" | "pdf",
): Promise<ArchivoComparativa | null> {
  const r = await cargarComparativa(supabase, id);
  if (!r) return null;
  const { comparativa: c } = r;
  const tareas = r.tareas.filter((t) => t.nombre.trim());
  const cargados = proveedoresCargados(c.proveedores, tareas);
  const d: DatosExportacion = {
    nombre: c.nombre,
    obra: c.obras?.nombre ?? null,
    fecha: c.fecha.split("-").reverse().join("/"),
    rubro: generalesDe(tareas, "rubro").join(", "),
    subobra: generalesDe(tareas, "subobra").join(", "),
    observaciones: observacionesDe(c),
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

// Formato de la planilla original de comparativas: letra, grises, amarillo del total y bordes
const LETRA = "Archivo Narrow";
const OSCURO = "FF666666";
const SEPARADOR = "FFBFBFBF";
const GRIS = "FFD9D9D9";
const CLARO = "FFF3F3F3";
const AMARILLO = "FFFFFF00";
const BLANCO = "FFFFFFFF";
const MONEDA = '_-"$"\\ * #,##0.00_-;\\-"$"\\ * #,##0.00_-;_-"$"\\ * "-"??_-;_-@';

type Borde = "medium" | "thin";
interface Estilo {
  tam: number;
  negrita?: boolean;
  color?: string;
  fondo?: string;
  alinear?: "left" | "center" | "right";
  /** Arriba, derecha, abajo, izquierda. */
  bordes?: [Borde?, Borde?, Borde?, Borde?];
  formato?: string;
}

function pintar(c: ExcelJS.Cell, e: Estilo) {
  c.font = { name: LETRA, size: e.tam, bold: !!e.negrita, color: { argb: e.color ?? "FF000000" } };
  if (e.fondo) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: e.fondo } };
  c.alignment = { horizontal: e.alinear ?? "center", vertical: "middle", wrapText: true };
  const [top, right, bottom, left] = (e.bordes ?? []).map((style) => style && { style, color: { argb: "FF000000" } });
  c.border = { top, right, bottom, left };
  if (e.formato) c.numFmt = e.formato;
}

/** Alto para que un texto largo se lea entero en una columna donde entran `ancho` letras por renglón. */
const alto = (minimo: number, textos: { texto: string | null | undefined; ancho: number }[]) =>
  Math.max(minimo, ...textos.map(({ texto, ancho }) => 19 * (texto ?? "").split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / ancho)), 0) + 4));

/** Excel con la estructura, las fórmulas y el formato de la planilla original de comparativas (se puede seguir editando). */
async function comparativaExcel(d: DatosExportacion) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("COMPARATIVA PTOS", {
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    views: [{ state: "frozen", xSplit: 4, ySplit: 3, zoomScale: 80 }],
  });
  const letra = (n: number) => ws.getColumn(n).letter;
  // B tareas, C unidad, D cantidad; después dos columnas por proveedor separadas por una angosta
  const col = (i: number) => 6 + i * 3;
  const fin = Math.max(4, ...d.proveedores.map((_, i) => col(i) + 1));
  const separadores = d.proveedores.map((_, i) => col(i) - 1);
  [9.3, 59.7, 11.4, 20.3].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  for (let c = 5; c <= fin; c++) ws.getColumn(c).width = separadores.includes(c) ? 2.3 : 27.9;

  // Encabezado
  const nombre = d.nombre.replace(/^comparativa\s*:?\s*/i, "");
  ws.getCell("B1").value = [`COMPARATIVA: ${nombre}`, d.rubro && `RUBRO: ${d.rubro}`, d.subobra && `SUBOBRA: ${d.subobra}`].filter(Boolean).join("   ·   ");
  ws.getRow(1).height = 32.25;
  for (let c = 2; c <= fin; c++) {
    pintar(ws.getCell(1, c), { tam: 18, fondo: GRIS, alinear: "left", bordes: ["thin", c === fin ? "thin" : undefined, "thin", c === 2 ? "thin" : undefined] });
    ws.getCell(1, c).alignment = { horizontal: "left", vertical: "middle" }; // el título sigue sobre las columnas de al lado
  }
  ws.getRow(2).height = 27;
  ws.getCell("B2").value = `OBRA: ${d.obra ?? ""}`;
  ws.getCell("C2").value = `FECHA: ${d.fecha}`;
  for (let c = 2; c <= 4; c++) {
    pintar(ws.getCell(2, c), { tam: 18, color: BLANCO, fondo: OSCURO });
    ws.getCell(2, c).alignment = { horizontal: "left", vertical: "middle", shrinkToFit: c === 2 };
  }
  separadores.forEach((c) => pintar(ws.getCell(2, c), { tam: 14, fondo: SEPARADOR }));
  ws.getRow(3).height = 19.5;
  ["TAREAS", "U", "CANTIDAD"].forEach((t, i) => {
    ws.getCell(3, 2 + i).value = t;
    pintar(ws.getCell(3, 2 + i), { tam: 14, negrita: true, bordes: ["thin", i === 2 ? "medium" : "thin", "thin", i ? "thin" : "medium"] });
  });

  // Tareas
  const primera = 4;
  const filas = Math.max(1, d.tareas.length);
  const ultima = primera + filas - 1;
  for (let f = primera; f <= ultima; f++) {
    const t = d.tareas[f - primera];
    const abajo = f === ultima ? "medium" : "thin";
    ws.getRow(f).height = alto(22.5, [{ texto: t?.nombre, ancho: 50 }]);
    [t?.nombre, t?.unidad, t?.cantidad].forEach((v, i) => {
      ws.getCell(f, 2 + i).value = v ?? null;
      pintar(ws.getCell(f, 2 + i), { tam: 14, alinear: i ? "center" : "left", bordes: ["thin", i === 2 ? "medium" : "thin", abajo, i ? "thin" : "medium"] });
    });
  }

  // Condiciones y totales: el texto va en B:D, a la derecha
  const fIva = ultima + 2;
  const fCond = fIva + 1;
  const fUltimaCond = fCond + FILAS_CONDICIONES.length - 1;
  const fNeto = fUltimaCond + 2;
  const fTotal = fNeto + 1;
  const fGanador = fTotal + 1;
  const fCosto = fGanador + 1;
  ws.getRow(fIva - 1).height = 8.25;
  ws.getRow(fNeto - 1).height = 15.75;
  const rotulo = (f: number, texto: string, e: Estilo) => {
    ws.getCell(f, 2).value = texto;
    for (let c = 2; c <= 4; c++) pintar(ws.getCell(f, c), { ...e, negrita: true, alinear: "right" });
    ws.mergeCells(f, 2, f, 4);
  };
  const fondoCond = (f: number) => ((f - fIva) % 2 ? CLARO : GRIS);
  const bordesCond = (f: number): Estilo["bordes"] => [f === fIva ? "medium" : undefined, "medium", f === fUltimaCond ? "medium" : undefined, "medium"];
  ["IVA", ...FILAS_CONDICIONES.map((c) => c.texto)].forEach((texto, i) => {
    const f = fIva + i;
    const clave = FILAS_CONDICIONES[i - 1]?.clave;
    ws.getRow(f).height = alto(24.75, clave ? d.proveedores.map((p) => ({ texto: String(p[clave] ?? ""), ancho: 23 })) : []);
    rotulo(f, texto, { tam: 14, fondo: fondoCond(f), bordes: bordesCond(f) });
  });
  const totales = [
    { f: fNeto, texto: "TOTAL SIN IMPUESTOS", altura: 36, fondo: CLARO },
    { f: fTotal, texto: d.textoTotal, altura: 33, fondo: AMARILLO },
    { f: fGanador, texto: "PROVEEDOR GANADOR", altura: 33, fondo: CLARO },
    { f: fCosto, texto: COSTO_FINAL, altura: 33, fondo: CLARO },
  ];
  const RECUADRO: Estilo["bordes"] = ["medium", "medium", "medium", "medium"];
  for (const t of totales) {
    ws.getRow(t.f).height = t.altura;
    rotulo(t.f, t.texto, { tam: 16, fondo: t.fondo, bordes: RECUADRO });
  }

  d.proveedores.forEach((p, i) => {
    const u = col(i);
    const t = u + 1;
    ws.getCell(2, u).value = p.titulo + (p.ganador ? " (GANADOR)" : "");
    [u, t].forEach((c) => pintar(ws.getCell(2, c), { tam: 14, negrita: true, color: BLANCO, fondo: OSCURO, bordes: [undefined, "medium", "thin", "medium"] }));
    ws.mergeCells(2, u, 2, t);
    ws.getCell(3, u).value = "PRECIO UNITARIO";
    ws.getCell(3, t).value = "PRECIO TOTAL";
    pintar(ws.getCell(3, u), { tam: 14, negrita: true, bordes: ["thin", "thin", "thin", "medium"] });
    pintar(ws.getCell(3, t), { tam: 14, negrita: true, bordes: ["thin", "medium", "thin", "thin"] });
    for (let f = primera; f <= ultima; f++) {
      const x = d.tareas[f - primera];
      const abajo = f === ultima ? "medium" : "thin";
      ws.getCell(f, u).value = x?.precios[p.id] ?? null;
      ws.getCell(f, t).value = { formula: `${letra(u)}${f}*$D${f}`, result: x ? precioTotal(x, p.id) : 0 };
      pintar(ws.getCell(f, u), { tam: 14, formato: MONEDA, bordes: ["thin", undefined, abajo, "medium"] });
      pintar(ws.getCell(f, t), { tam: 14, formato: MONEDA, bordes: ["thin", "medium", abajo, "medium"] });
    }
    for (let f = fIva; f <= fUltimaCond; f++) {
      const clave = FILAS_CONDICIONES[f - fCond]?.clave;
      const pct = clave === "anticipo" ? numeroAnticipo(p.anticipo) : null;
      const valor = f === fIva ? p.iva : pct == null ? p[clave!] || null : pct / 100;
      ws.getCell(f, t).value = valor;
      const entero = typeof valor === "number" && Math.abs(valor * 100 - Math.round(valor * 100)) < 1e-9;
      pintar(ws.getCell(f, t), { tam: 14, negrita: true, fondo: fondoCond(f), bordes: bordesCond(f), formato: typeof valor === "number" ? (entero ? "0%" : "0.0#%") : undefined });
      // La columna del precio unitario queda en blanco, como en la planilla
      pintar(ws.getCell(f, u), { tam: 14, fondo: BLANCO, bordes: [f === fIva ? "medium" : undefined, "medium", f === fUltimaCond ? "medium" : undefined, "medium"] });
    }
    ws.getCell(fNeto, t).value = { formula: `SUM(${letra(t)}${primera}:${letra(t)}${ultima})`, result: p.totales.neto };
    ws.getCell(fTotal, t).value = { formula: `${letra(t)}${fNeto}*(1+${letra(t)}${fIva})`, result: p.totales.total };
    ws.getCell(fGanador, t).value = p.ganador ? "GANADOR" : null;
    ws.getCell(fCosto, t).value = p.licen ? null : (p.costo_final ?? null);
    for (const x of totales) pintar(ws.getCell(x.f, t), { tam: 14, negrita: true, fondo: x.fondo, bordes: RECUADRO, formato: x.f === fGanador ? undefined : MONEDA });
  });

  if (d.observaciones) {
    const fObs = fCosto + 2;
    ws.getRow(fObs).height = 24.75;
    ws.getCell(fObs, 2).value = "OBSERVACIONES";
    ws.getCell(fObs + 1, 2).value = d.observaciones;
    for (let c = 2; c <= fin; c++) {
      pintar(ws.getCell(fObs, c), { tam: 14, negrita: true, fondo: GRIS, alinear: "left", bordes: RECUADRO });
      pintar(ws.getCell(fObs + 1, c), { tam: 14, alinear: "left", bordes: RECUADRO });
    }
    ws.mergeCells(fObs, 2, fObs, fin);
    ws.mergeCells(fObs + 1, 2, fObs + 1, fin);
    ws.getCell(fObs + 1, 2).alignment = { horizontal: "left", vertical: "top", wrapText: true };
    ws.getRow(fObs + 1).height = alto(24.75, [{ texto: d.observaciones, ancho: 75 + d.proveedores.length * 45 }]);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
