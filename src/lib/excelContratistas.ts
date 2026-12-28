import ExcelJS from "exceljs";
import { claveTexto } from "@/lib/presupuestos/texto";

/** Excel para ponerle rubro a los contratistas: se descarga del directorio, se completa y se vuelve a subir. Corre en el navegador. */
const COLUMNAS = ["CONTRATISTA", "RUBRO", "OTRO RUBRO (OPCIONAL)", "PARECIDO EN EL DIRECTORIO"] as const;

export interface FilaContratista {
  nombre: string;
  rubros: string[];
  /** Proveedor del directorio con un nombre parecido, para orientar. */
  parecido: string;
  /** El rubro salió del parecido: hay que revisarlo. */
  sugerido: boolean;
}

export async function armarExcel(filas: FilaContratista[], rubros: string[]): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("CONTRATISTAS", { views: [{ state: "frozen", ySplit: 1 }] });
  const lista = wb.addWorksheet("RUBROS", { state: "hidden" });
  rubros.forEach((r, i) => { lista.getCell(i + 1, 1).value = r; });
  ws.columns = [46, 34, 34, 60].map((width) => ({ width }));
  const titulo = ws.addRow([...COLUMNAS]);
  titulo.height = 24;
  titulo.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2B4164" } };
    c.alignment = { vertical: "middle" };
  });
  for (const f of filas) {
    const fila = ws.addRow([f.nombre, f.rubros[0] ?? null, f.rubros[1] ?? null, f.parecido || null]);
    for (const n of [2, 3]) {
      const celda = fila.getCell(n);
      celda.dataValidation = {
        type: "list", allowBlank: true, formulae: [`RUBROS!$A$1:$A$${rubros.length}`],
        showErrorMessage: true, errorTitle: "Rubro", error: "Elegí un rubro de la lista.",
      };
      celda.border = { top: { style: "thin", color: { argb: "FFBFBFBF" } }, bottom: { style: "thin", color: { argb: "FFBFBFBF" } }, left: { style: "thin", color: { argb: "FFBFBFBF" } }, right: { style: "thin", color: { argb: "FFBFBFBF" } } };
    }
    if (f.sugerido) fila.getCell(2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF2CC" } };
    fila.getCell(4).font = { color: { argb: "FF7F7F7F" } };
  }
  return new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export interface LecturaExcel { cambios: { nombre: string; rubros: string[] }[]; sinRubro: number; problemas: string[] }

/** Lee el Excel completado. Las filas sin rubro no cambian nada; lo que no se reconoce vuelve en `problemas`. */
export async function leerExcel(archivo: ArrayBuffer, contratistas: string[], rubros: string[]): Promise<LecturaExcel> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(archivo);
  const ws = wb.getWorksheet("CONTRATISTAS") ?? wb.worksheets[0];
  const titulos = new Map<string, number>();
  ws?.getRow(1).eachCell((c, n) => titulos.set(claveTexto(c.text), n));
  const [colNombre, colRubro, colOtro] = COLUMNAS.map((t) => titulos.get(claveTexto(t)));
  if (!ws || !colNombre || !colRubro) throw new Error('No es el Excel de contratistas: tiene que tener las columnas "CONTRATISTA" y "RUBRO". Descargalo de esta pantalla.');

  const porClave = (xs: string[]) => new Map(xs.map((x) => [claveTexto(x), x]));
  const [nombres, opciones] = [porClave(contratistas), porClave(rubros)];
  const cambios = new Map<string, string[]>();
  const problemas: string[] = [];
  let sinRubro = 0;
  ws.eachRow((fila, n) => {
    if (n === 1) return;
    const escrito = fila.getCell(colNombre).text.trim();
    if (!escrito) return;
    const elegidos = [colRubro, colOtro].flatMap((c) => (c ? [fila.getCell(c).text.trim()] : [])).filter(Boolean);
    if (!elegidos.length) return void sinRubro++;
    const nombre = nombres.get(claveTexto(escrito));
    if (!nombre) return void problemas.push(`Fila ${n}: "${escrito}" no está entre los contratistas para completar.`);
    const validos = elegidos.flatMap((r) => {
      const rubro = opciones.get(claveTexto(r));
      if (!rubro) problemas.push(`Fila ${n}: el rubro "${r}" de ${nombre} no existe.`);
      return rubro ? [rubro] : [];
    });
    if (validos.length) cambios.set(nombre, [...new Set(validos)]);
  });
  return { cambios: [...cambios].map(([nombre, r]) => ({ nombre, rubros: r })), sinRubro, problemas };
}
