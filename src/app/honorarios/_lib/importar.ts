import ExcelJS from "exceljs";
import type { TipoNovedad } from "./calculo";

/**
 * Lee la planilla de honorarios que se usaba en Excel: colaboradores en columnas (desde la E), los meses con PAGADO y
 * ESTIMACION, las novedades del mes de la celda B1 y el prorrateo por obra. Se ubica por los textos, no por el número de fila.
 */
export interface PlanillaLeida {
  colaboradores: { nombre: string; puesto: string | null; razon_social: string; iva: boolean; ajusta: boolean; obras: string[] }[];
  meses: { periodo: string; pct: number | null; ipc_real: number | null; bases: Record<string, number> }[];
  /** Mes al que corresponden las novedades y el prorrateo. */
  periodo: string;
  valor_dia: number;
  novedades: { colaborador: string; tipo: TipoNovedad; cantidad: number; unitario: number; detalle: string | null }[];
  obras: { nombre: string; grupo: string | null }[];
  prorrateo: { colaborador: string; obra: string; concepto: "honorario" | "iva"; importe: number }[];
  avisos: string[];
}

const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
const limpio = (s: string) => s.replace(/\s+/g, " ").trim();
const plano = (s: string) => limpio(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const mesEn = (s: string) => MESES.findIndex((m) => plano(s).split(" ").includes(m));

function valor(c: ExcelJS.Cell): string | number | null {
  let v: unknown = c.value;
  if (v && typeof v === "object" && ("formula" in v || "sharedFormula" in v)) v = (v as { result?: unknown }).result ?? null;
  if (v && typeof v === "object" && "richText" in v) v = (v as { richText: { text: string }[] }).richText.map((t) => t.text).join("");
  return typeof v === "string" || typeof v === "number" ? v : null;
}
const numero = (c: ExcelJS.Cell) => {
  const v = valor(c);
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};
const texto = (c: ExcelJS.Cell) => limpio(String(valor(c) ?? ""));
const nota = (c: ExcelJS.Cell) => {
  const n = c.note;
  const t = typeof n === "string" ? n : (n?.texts?.map((x) => x.text).join("") ?? "");
  // La primera línea del comentario es el nombre de quien lo escribió
  return limpio(t.replace(/^[^\n]*:\s*\n/, "").replace(/\n+/g, " · ").replace(/( · )+$/, "")).replace(/^· |·$/g, "").trim() || null;
};
const periodoDe = (anio: number, mes: number) => `${anio}-${String(mes + 1).padStart(2, "0")}-01`;

export async function leerPlanilla(archivo: ArrayBuffer): Promise<PlanillaLeida> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(archivo as Parameters<typeof wb.xlsx.load>[0]);
  const ws = wb.worksheets.find((w) => plano(texto(w.getCell("A2"))) === "HONORARIOS");
  if (!ws) throw new Error("No parece la planilla de honorarios: ninguna hoja dice HONORARIOS en la celda A2.");
  const avisos: string[] = [];
  const celda = (f: number, c: number) => ws.getRow(f).getCell(c);
  const filaCon = (t: string) => {
    for (let f = 1; f <= ws.rowCount; f++) if (plano(texto(celda(f, 1))) === t) return f;
    throw new Error(`No encontré la fila "${t}" en la planilla.`);
  };

  // Colaboradores: de la columna E hasta la de IVA, que es el del colaborador anterior
  let columnaIva = 0;
  for (let c = 5; c <= ws.columnCount && !columnaIva; c++) if (plano(texto(celda(2, c))) === "IVA") columnaIva = c;
  const fin = columnaIva || ws.columnCount + 1;
  const columnas: { c: number; nombre: string; puesto: string | null }[] = [];
  for (let c = 5; c < fin; c++) {
    const [arriba, abajo] = [texto(celda(1, c)), texto(celda(2, c))];
    if (!abajo) continue;
    if (plano(abajo) === "HONORARIOS") columnas.push({ c, nombre: arriba, puesto: null });
    else columnas.push({ c, nombre: abajo, puesto: arriba || null });
  }
  if (!columnas.length) throw new Error("No encontré colaboradores en la fila 2 de la planilla.");
  for (let c = fin + 1; c <= ws.columnCount; c++) if (texto(celda(2, c))) avisos.push(`La columna "${texto(celda(2, c))}" quedó afuera: está después de la de IVA.`);
  const conIva = columnaIva ? columnas[columnas.length - 1] : null;

  const m1 = texto(celda(1, 2));
  const anio1 = Number(m1.match(/20\d{2}/)?.[0]);
  if (mesEn(m1) < 0 || !anio1) throw new Error('La celda B1 tiene que decir el mes y el año, por ejemplo "NOVIEMBRE 2026".');
  const periodo = periodoDe(anio1, mesEn(m1));

  // Meses: la fila ESTIMACION trae el % aplicado y el IPC real del mes siguiente que figura como PAGADO
  const [cPct, cIpc] = [fin + (columnaIva ? 1 : 0), fin + (columnaIva ? 2 : 1)];
  const filaBase = filaCon("HONORARIO BASE A PAGAR");
  const meses: PlanillaLeida["meses"] = [];
  let anio = 0;
  let anterior = -1;
  let estimado: { mes: number; pct: number | null; ipc: number | null } | null = null;
  for (let f = 4; f < filaBase; f++) {
    const tipo = plano(texto(celda(f, 4)));
    if (tipo !== "PAGADO" && tipo !== "ESTIMACION") continue;
    // En algunas filas el nombre está en la columna A y en otras en la B
    const mes = mesEn(`${texto(celda(f, 1))} ${texto(celda(f, 2))}`);
    if (mes < 0) continue;
    const [pct, ipc] = [numero(celda(f, cPct)), numero(celda(f, cIpc))];
    if (tipo === "ESTIMACION") {
      estimado = { mes, pct, ipc };
      continue;
    }
    const escrito = numero(celda(f, 1));
    if (escrito && escrito > 2000 && escrito < 2100) anio = escrito;
    else if (anio && mes < anterior) anio++;
    anterior = mes;
    if (!anio) throw new Error("No encontré el año del primer mes en la columna A.");
    const bases = Object.fromEntries(columnas.flatMap(({ c, nombre }) => (numero(celda(f, c)) ? [[nombre, numero(celda(f, c))!]] : [])));
    const e = estimado?.mes === mes ? estimado : null;
    estimado = null;
    const aplicado = e?.pct ?? pct;
    if (!Object.keys(bases).length && aplicado == null) continue;
    // En el mes que todavía no se pagó, el "IPC real" de la planilla es una estimación
    meses.push({ periodo: periodoDe(anio, mes), pct: aplicado, ipc_real: Object.keys(bases).length ? (e?.ipc ?? ipc) : null, bases });
  }

  // Novedades: "=85000*3" se lee como 3 de 85.000
  const novedades: PlanillaLeida["novedades"] = [];
  let valor_dia = 0;
  for (const [etiqueta, tipo] of [["ADELANTOS", "adelanto"], ["VIATICOS", "viatico"], ["SABADOS/FERIADOS", "dia"], ["EXTRAS", "extra"]] as const) {
    const f = filaCon(etiqueta);
    for (const { c, nombre } of columnas) {
      const celdaN = celda(f, c);
      const importe = numero(celdaN);
      if (!importe) continue;
      const por = celdaN.formula?.match(/^=?\s*(\d+(?:\.\d+)?)\s*\*\s*(\d+(?:\.\d+)?)\s*$/);
      const [unitario, cantidad] = por ? [Number(por[1]), Number(por[2])] : [importe, 1];
      if (tipo === "dia" && por) valor_dia = unitario;
      novedades.push({ colaborador: nombre, tipo, cantidad, unitario, detalle: nota(celdaN) });
    }
  }

  // Prorrateo
  const obras: PlanillaLeida["obras"] = [];
  const prorrateo: PlanillaLeida["prorrateo"] = [];
  const filaTotal = filaCon("TOTAL");
  for (let f = filaCon("PRORATEO EN OBRAS") + 1; f < filaTotal; f++) {
    const nombre = texto(celda(f, 2));
    if (!nombre) continue;
    if (obras.some((o) => plano(o.nombre) === plano(nombre))) {
      avisos.push(`La obra "${nombre}" está repetida: se tomó la primera.`);
      continue;
    }
    obras.push({ nombre, grupo: texto(celda(f, 1)) || null });
    for (const { c, nombre: colaborador } of columnas) {
      const importe = numero(celda(f, c));
      if (importe) prorrateo.push({ colaborador, obra: nombre, concepto: "honorario", importe });
    }
    const iva = columnaIva ? numero(celda(f, columnaIva)) : null;
    if (iva && conIva) prorrateo.push({ colaborador: conIva.nombre, obra: nombre, concepto: "iva", importe: iva });
  }

  const filaRazon = filaCon("RAZON SOCIAL A FACTURAR");
  // A quien se le pagó lo mismo los últimos tres meses, con ajuste de por medio, no se le aplica el ajuste mensual
  const pagados = meses.filter((m) => Object.keys(m.bases).length).slice(-3);
  const congelado = (n: string) => pagados.length === 3 && pagados.every((m) => m.pct && m.bases[n] && m.bases[n] === pagados[0].bases[n]);
  const congelados = columnas.map((c) => c.nombre).filter(congelado);
  if (congelados.length) avisos.push(`Sin ajuste mensual, porque su honorario no cambió en los últimos tres meses: ${congelados.join(", ")}. Se cambia en Colaboradores.`);
  return {
    colaboradores: columnas.map(({ c, nombre, puesto }) => ({
      nombre, puesto,
      razon_social: plano(texto(celda(filaRazon, c))) || "BECON",
      iva: nombre === conIva?.nombre,
      ajusta: !congelado(nombre),
      obras: prorrateo.filter((p) => p.colaborador === nombre && p.concepto === "honorario").map((p) => p.obra),
    })),
    meses, periodo, valor_dia, novedades, obras, prorrateo, avisos,
  };
}
