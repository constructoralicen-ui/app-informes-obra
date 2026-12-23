/** Estructura y cálculos de una comparativa, con las mismas filas y fórmulas que el Excel de comparativas. */

export const PRECIOS_LICEN = "Precios Licen";

export interface Condiciones {
  iva: number;
  tipo_factura: string;
  anticipo: string;
  forma_pago: string;
  tiempo_trabajo: string;
  tiempo_inicio: string;
  flete: string;
  dolar: string;
  bonificacion: string;
}

export interface Proveedor extends Condiciones {
  id: string;
  nombre: string;
  /** Columna "Precios Licen": precios de referencia, no compite. Siempre es la última. */
  licen: boolean;
}

/** Filas de condiciones, en el orden y con los textos del Excel (la de IVA va aparte, porque es un número). */
export const FILAS_CONDICIONES: { clave: Exclude<keyof Condiciones, "iva">; texto: string }[] = [
  { clave: "tipo_factura", texto: "TIPO DE FACTURA" },
  { clave: "anticipo", texto: "% DE ANTICIPO" },
  { clave: "forma_pago", texto: "FORMA DE PAGO" },
  { clave: "tiempo_trabajo", texto: "TIEMPO DEL TRABAJO" },
  { clave: "tiempo_inicio", texto: "TIEMPO PARA INICIO" },
  { clave: "flete", texto: "FLETE" },
  { clave: "dolar", texto: "PRECIO DE DÓLAR" },
  { clave: "bonificacion", texto: "BONIFICACIÓN" },
];

export interface TareaComparada {
  id: string;
  nombre: string;
  /** Como la escribió el usuario, si después se mejoró la redacción. */
  nombre_original: string | null;
  unidad: string;
  cantidad: number | null;
  rubro: string;
  subobra: string;
  /** Precio unitario sin IVA de cada proveedor, por id. */
  precios: Record<string, number | null>;
  origen_licen: string | null;
  tarea_id: string | null;
  material_id: string | null;
}

const CONDICIONES_VACIAS: Condiciones = {
  iva: 0.21, tipo_factura: "", anticipo: "", forma_pago: "", tiempo_trabajo: "", tiempo_inicio: "", flete: "", dolar: "", bonificacion: "",
};

export const proveedorNuevo = (id: string, licen = false): Proveedor => ({ id, nombre: licen ? PRECIOS_LICEN : "", licen, ...CONDICIONES_VACIAS });

export const nombreProveedor = (p: Proveedor, posicion: number) => p.nombre.trim() || `Proveedor ${posicion + 1}`;

export const precioTotal = (t: Pick<TareaComparada, "cantidad" | "precios">, proveedor: string) =>
  Number(t.precios[proveedor] ?? 0) * Number(t.cantidad ?? 0);

export interface TotalProveedor {
  /** TOTAL SIN IMPUESTOS: suma de los precios totales. */
  neto: number;
  /** Total con el IVA de la fila IVA. */
  total: number;
  /** Tareas sin precio de este proveedor. */
  faltan: number;
}

export function totalesDe(tareas: TareaComparada[], p: Proveedor): TotalProveedor {
  const neto = tareas.reduce((a, t) => a + precioTotal(t, p.id), 0);
  return { neto, total: neto * (1 + p.iva), faltan: tareas.filter((t) => t.nombre.trim() && !t.precios[p.id]).length };
}

/** Igual que en el Excel si todos llevan 21 %; si alguno lleva otro IVA, el texto no puede decir 21 %. */
export const textoTotalConIva = (proveedores: Proveedor[]) =>
  proveedores.every((p) => p.iva === 0.21) ? "TOTAL 21% IVA INCLUIDO" : "TOTAL IVA INCLUIDO";

/** Proveedores que se muestran al exportar: los que tienen nombre o algún precio, y siempre Precios Licen. */
export const proveedoresCargados = (proveedores: Proveedor[], tareas: TareaComparada[]) =>
  proveedores.filter((p) => p.licen || p.nombre.trim() || tareas.some((t) => t.precios[p.id]));

/** Ids de los proveedores con el menor valor (sin contar Precios Licen). Vacío si hay menos de dos para comparar. */
export function masBaratos(proveedores: Proveedor[], valor: (p: Proveedor) => number | null | undefined): Set<string> {
  const con = proveedores.filter((p) => !p.licen).map((p) => ({ id: p.id, v: valor(p) })).filter((x): x is { id: string; v: number } => !!x.v);
  if (con.length < 2) return new Set();
  const min = Math.min(...con.map((x) => x.v));
  return new Set(con.filter((x) => x.v === min).map((x) => x.id));
}

/** De dónde vino algo creado en una comparativa: "Comparativa: Pintura Frente". */
export const origenComparativa = (nombre: string) => `Comparativa: ${nombre.replace(/^comparativa\s*:?\s*/i, "") || nombre}`;

/** "Comparativa Pintura Frente" → "PRESUPUESTO pintura frente": así se llama la tarea que agrupa en ClickUp. */
export function nombreEnClickUp(nombre: string) {
  const resto = nombre.toLowerCase().replace(/comparativas?\s*:?/g, "\u0000").replace(/\s+/g, " ").trim();
  return (resto.includes("\u0000") ? resto.replace("\u0000", "PRESUPUESTO ").replaceAll("\u0000", "") : `PRESUPUESTO ${resto}`)
    .replace(/\s+/g, " ")
    .trim();
}
