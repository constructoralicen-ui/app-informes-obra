import { mesCorto } from "./calculo";

/** Un importe con todo lo que sirve para agruparlo. */
export interface Hecho {
  periodo: string;
  colaborador: string;
  razon: string;
  concepto: string;
  obra?: string;
  cliente?: string;
  importe: number;
}
export type Dimension = "colaborador" | "obra" | "cliente" | "razon" | "concepto" | "mes" | "anio";
export const DIMENSIONES: Record<Dimension, string> = {
  colaborador: "Colaborador", obra: "Obra", cliente: "Cliente", razon: "Razón social", concepto: "Concepto", mes: "Mes", anio: "Año",
};
const valor = (h: Hecho, d: Dimension) => (d === "mes" ? h.periodo : d === "anio" ? h.periodo.slice(0, 4) : (h[d] ?? "—"));
export const etiqueta = (d: Dimension, v: string) => (d === "mes" ? mesCorto(v) : v);

/** La tabla dinámica: suma por fila y columna. Los meses y años van en orden; el resto, de mayor a menor. */
export function cruzar(hechos: Hecho[], filas: Dimension, columnas: Dimension | null) {
  const celdas = new Map<string, number>();
  const totalFila = new Map<string, number>();
  const totalColumna = new Map<string, number>();
  const sumar = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
  for (const h of hechos) {
    const f = valor(h, filas);
    sumar(totalFila, f, h.importe);
    if (!columnas) continue;
    const c = valor(h, columnas);
    sumar(totalColumna, c, h.importe);
    sumar(celdas, `${f}\n${c}`, h.importe);
  }
  const ordenar = (m: Map<string, number>, d: Dimension) => [...m.keys()].sort((a, b) => (d === "mes" || d === "anio" ? a.localeCompare(b) : m.get(b)! - m.get(a)!));
  return {
    filas: ordenar(totalFila, filas),
    columnas: columnas ? ordenar(totalColumna, columnas) : [],
    celda: (f: string, c: string) => celdas.get(`${f}\n${c}`) ?? 0,
    totalFila, totalColumna,
    total: hechos.reduce((a, h) => a + h.importe, 0),
  };
}
