import ExcelJS from "exceljs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aplicarFuente, nombreArchivo } from "@/lib/presupuestos/exportar";
import { aCeldas, clave, columnasDe, nombreMes, TIPOS_NOVEDAD, totalPorRazon } from "./calculo";
import { cargarMes, sin, type DatosMes } from "./datos";
import { extractoPdf, planillaPdf } from "./pdf";

export const BUCKET = "honorarios";
export const MIME = { pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } as const;

/** La planilla del mes lista para dibujar: columnas, obras con importe y totales. */
export function armarPlanilla(d: DatosMes) {
  const celdas = aCeldas(d.prorrateo);
  const columnas = columnasDe(d.personas);
  const porId = Object.fromEntries(d.personas.map((p) => [p.colaborador.id, p]));
  const razonDe = Object.fromEntries(d.personas.map((p) => [p.colaborador.id, p.honorario.razon_social]));
  const razones = [...new Set([...d.config.razones, ...Object.values(razonDe)])];
  const obras = d.obras
    .map((o) => {
      const razon = totalPorRazon(o.id, columnas, celdas, razonDe);
      return { ...o, razon, total: Object.values(razon).reduce((a, b) => a + b, 0), importes: columnas.map((c) => celdas[clave(o.id, c.colaborador_id, c.concepto)] ?? 0) };
    })
    .filter((o) => o.total);
  // Cómo se llega al total de cada colaborador, que es lo que se reparte entre las obras; el IVA va en su propia columna
  const deCada = (f: (p: DatosMes["personas"][number]) => number) => columnas.map((c) => (c.concepto === "iva" ? 0 : f(porId[c.colaborador_id])));
  const resumen = [
    { nombre: "Honorario base", valores: deCada((p) => p.total.base) },
    ...TIPOS_NOVEDAD.filter((t) => t.clave !== "adelanto").map((t) => ({ nombre: t.plural, valores: deCada((p) => p.total.porTipo[t.clave]) })),
    { nombre: "IVA", valores: columnas.map((c) => (c.concepto === "iva" ? c.total : 0)) },
  ];
  // Los adelantos no cambian el costo de las obras, solo lo que falta pagar
  const pago = d.personas.some((p) => p.total.porTipo.adelanto)
    ? [
        { nombre: "Adelantos ya pagados", valores: deCada((p) => -p.total.porTipo.adelanto) },
        { nombre: "A pagar", valores: columnas.map((c) => (c.concepto === "iva" ? c.total : porId[c.colaborador_id].total.neto)) },
      ]
    : [];
  return { mes: nombreMes(d.periodo), columnas, razones, razonDe, obras, resumen, pago, totales: columnas.map((c) => c.total) };
}
export type Planilla = ReturnType<typeof armarPlanilla>;

export function armarExtracto(d: DatosMes, colaborador: string) {
  const persona = d.personas.find((p) => p.colaborador.id === colaborador);
  if (!persona) throw new Error("El colaborador no tiene honorarios en este mes.");
  return {
    mes: nombreMes(d.periodo),
    ...persona,
    novedades: d.novedades.filter((n) => n.colaborador_id === colaborador),
    obras: d.obras.flatMap((o) => {
      const importe = d.prorrateo.filter((p) => p.obra_id === o.id && p.colaborador_id === colaborador).reduce((a, p) => a + p.importe, 0);
      return importe ? [{ nombre: o.nombre, importe }] : [];
    }),
  };
}
export type Extracto = ReturnType<typeof armarExtracto>;

const MONEDA = '"$" #,##0.00;[Red]-"$" #,##0.00';
const relleno = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
function pintar(fila: ExcelJS.Row, ancho: number, oscuro: boolean) {
  for (let c = 1; c <= ancho; c++) {
    fila.getCell(c).fill = relleno(oscuro ? "FF2B4164" : "FFE6EAF0");
    if (oscuro) fila.getCell(c).font = { bold: true, color: { argb: "FFFFFFFF" } };
  }
}
const letra = (n: number): string => (n > 26 ? letra(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));

async function planillaExcel(p: Planilla) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(p.mes, { pageSetup: { orientation: "landscape", paperSize: 8 as ExcelJS.PaperSize, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const primera = 3 + p.razones.length; // columna del primer colaborador
  const ancho = primera + p.columnas.length - 1;
  const titulos = new Set<number>();
  titulos.add(ws.addRow([`HONORARIOS · ${p.mes.toUpperCase()}`]).number);
  ws.addRow([]);
  const cab = ws.addRow(["CLIENTE", "OBRA", ...p.razones, ...p.columnas.map((c) => c.nombre)]);
  titulos.add(cab.number);
  pintar(cab, ancho, true);
  cab.alignment = { wrapText: true, vertical: "middle", horizontal: "center" };
  const filaDe = (nombre: string, valores: (number | string)[]) => {
    const f = ws.addRow(["", nombre, ...p.razones.map(() => ""), ...valores.map((v) => v || "")]);
    for (let c = 3; c <= ancho; c++) f.getCell(c).numFmt = MONEDA;
    return f;
  };
  for (const r of p.resumen) filaDe(r.nombre, r.valores);
  filaDe("Razón social", p.columnas.map((c) => p.razonDe[c.colaborador_id]));
  const total = filaDe("TOTAL POR COLABORADOR", p.totales);
  titulos.add(total.number);
  pintar(total, ancho, false);
  for (const r of p.pago) filaDe(r.nombre, r.valores);
  ws.addRow([]);

  const desde = ws.rowCount + 1;
  for (const o of p.obras) {
    const f = ws.addRow([o.grupo ?? "", o.nombre, ...p.razones.map((r) => o.razon[r] || ""), ...o.importes.map((v) => v || "")]);
    for (let c = 3; c <= ancho; c++) f.getCell(c).numFmt = MONEDA;
    // El total por razón social es una fórmula: si se corrige un importe en el Excel, se actualiza
    p.razones.forEach((r, i) => {
      const suyas = p.columnas.flatMap((c, k) => (p.razonDe[c.colaborador_id] === r ? [`${letra(primera + k)}${f.number}`] : []));
      if (suyas.length) f.getCell(3 + i).value = { formula: suyas.join("+"), result: o.razon[r] ?? 0 };
    });
  }
  const hasta = ws.rowCount;
  const pie = ws.addRow(["", "TOTAL"]);
  titulos.add(pie.number);
  if (hasta >= desde)
    for (let c = 3; c <= ancho; c++) {
      const result = c < primera ? p.obras.reduce((a, o) => a + (o.razon[p.razones[c - 3]] ?? 0), 0) : p.obras.reduce((a, o) => a + o.importes[c - primera], 0);
      pie.getCell(c).value = { formula: `SUM(${letra(c)}${desde}:${letra(c)}${hasta})`, result };
      pie.getCell(c).numFmt = MONEDA;
    }
  pintar(pie, ancho, false);
  ws.columns.forEach((c, i) => (c.width = i === 0 ? 24 : i === 1 ? 52 : 20));
  ws.views = [{ state: "frozen", xSplit: 2, ySplit: cab.number }];
  aplicarFuente(ws, titulos);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function extractoExcel(e: Extracto) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Honorarios", { pageSetup: { paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const titulos = new Set<number>();
  const titulo = (t: string) => titulos.add(ws.addRow([t]).number);
  const fila = (nombre: string, detalle: string, importe: number, negrita = false) => {
    const f = ws.addRow([nombre, detalle, importe]);
    f.getCell(3).numFmt = MONEDA;
    if (negrita) {
      titulos.add(f.number);
      pintar(f, 3, false);
    }
  };
  titulo(`HONORARIOS · ${e.mes.toUpperCase()}`);
  titulo(e.colaborador.nombre);
  ws.addRow([`Factura a: ${e.honorario.razon_social}`]);
  ws.addRow([]);
  fila("Honorario base", "", e.total.base);
  for (const l of lineasNovedades(e)) fila(l.nombre, l.detalle, l.importe);
  if (e.total.iva) fila("IVA", "", e.total.iva);
  fila("TOTAL A FACTURAR", "", e.total.neto + e.total.iva, true);
  if (e.obras.length) {
    ws.addRow([]);
    titulo(tituloObras(e));
    for (const o of e.obras) fila(o.nombre, "", o.importe);
  }
  ws.columns = [{ width: 52 }, { width: 52 }, { width: 24 }];
  aplicarFuente(ws, titulos);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Lo repartido es el honorario completo: si hubo adelantos, no coincide con lo que se paga este mes. */
export const tituloObras = (e: Extracto) => `Distribución por obra${e.total.porTipo.adelanto ? " (sin descontar adelantos)" : ""}`;

/** Las novedades como renglones: "Sábado · 3 × $ 85.000 · 7, 14 y 21". */
export function lineasNovedades(e: Extracto) {
  return TIPOS_NOVEDAD.flatMap((t) =>
    e.novedades.filter((n) => n.tipo === t.clave).map((n) => ({
      nombre: t.nombre,
      detalle: [
        n.fecha && n.fecha.split("-").reverse().join("/"),
        n.km && `${n.km.toLocaleString("es-AR")} km`,
        n.cantidad !== 1 && `${n.cantidad.toLocaleString("es-AR")} × $ ${n.unitario.toLocaleString("es-AR")}`,
        n.detalle,
      ].filter(Boolean).join(" · "),
      importe: (t.clave === "adelanto" ? -1 : 1) * n.importe,
    })),
  );
}

/** Arma los archivos del mes y los guarda en Documentos. Devuelve cuántos guardó. */
export async function exportarMes(db: SupabaseClient, periodo: string, formato: "pdf" | "xlsx", quienes: "planilla" | string[]) {
  const d = await cargarMes(db, periodo);
  if (d.mes?.estado !== "confirmado") throw new Error("Primero confirmá la planilla del mes.");
  const pedidos = quienes === "planilla" ? [null] : quienes;
  for (const id of pedidos) {
    let nombre: string;
    let contenido: Buffer;
    if (id === null) {
      const p = armarPlanilla(d);
      nombre = `Honorarios ${p.mes} - Planilla`;
      contenido = formato === "pdf" ? await planillaPdf(p) : await planillaExcel(p);
    } else {
      const e = armarExtracto(d, id);
      nombre = `Honorarios ${e.mes} - ${e.colaborador.nombre}`;
      contenido = formato === "pdf" ? await extractoPdf(e) : await extractoExcel(e);
    }
    const ruta = `${periodo.slice(0, 7)}/${crypto.randomUUID()}-${nombreArchivo(nombre)}.${formato}`;
    const { error } = await db.storage.from(BUCKET).upload(ruta, contenido, { contentType: MIME[formato] });
    if (error) throw new Error(`No se pudo guardar ${nombre}: ${error.message}`);
    sin(await db.from("hon_documentos").insert({ periodo, nombre: `${nombre}.${formato}`, formato, colaborador_id: id, ruta }));
  }
  return pedidos.length;
}
