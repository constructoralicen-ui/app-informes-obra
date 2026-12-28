/** Estructura y cálculos de una comparativa, con las mismas filas y fórmulas que el Excel de comparativas. */

export const PRECIOS_LICEN = "Precios Licen";

export interface Condiciones {
  iva: number;
  tipo_factura: string;
  anticipo: string;
  forma_pago: string;
  tiempo_trabajo: string;
  tiempo_inicio: string;
  /** Lo que se terminó acordando con el proveedor, en pesos. */
  costo_final?: number | null;
  /** Filas que ya no se cargan: lo escrito antes se muestra en las observaciones. */
  flete?: string;
  dolar?: string;
  bonificacion?: string;
}

export interface Proveedor extends Condiciones {
  id: string;
  nombre: string;
  /** Columna "Precios Licen": precios de referencia, no compite. Siempre es la última. */
  licen: boolean;
}

/** Filas de condiciones, en el orden y con los textos del Excel (la de IVA va aparte, porque es un número). */
export const FILAS_CONDICIONES: { clave: "tipo_factura" | "anticipo" | "forma_pago" | "tiempo_trabajo" | "tiempo_inicio"; texto: string }[] = [
  { clave: "tipo_factura", texto: "TIPO DE FACTURA" },
  { clave: "anticipo", texto: "% DE ANTICIPO" },
  { clave: "forma_pago", texto: "FORMA DE PAGO" },
  { clave: "tiempo_trabajo", texto: "TIEMPO DEL TRABAJO" },
  { clave: "tiempo_inicio", texto: "TIEMPO PARA INICIO" },
];

/** Condiciones que hay que completar en cada proveedor para finalizar. */
export const OBLIGATORIAS: ReadonlySet<string> = new Set(["tipo_factura", "tiempo_trabajo", "tiempo_inicio"]);

/** Condiciones obligatorias vacías de cada proveedor que cotizó o tiene nombre. Precios Licen no lleva. */
export const condicionesQueFaltan = (proveedores: Proveedor[], tareas: TareaComparada[]) =>
  proveedoresCargados(proveedores, tareas)
    .filter((p) => !p.licen)
    .map((p) => ({ id: p.id, nombre: nombreProveedor(p, proveedores.indexOf(p)), filas: FILAS_CONDICIONES.filter((f) => OBLIGATORIAS.has(f.clave) && !p[f.clave]?.trim()) }))
    .filter((x) => x.filas.length);

/** "Falta completar: Pinturas Sur (tipo de factura, tiempo para inicio)." */
export const textoQueFalta = (faltan: ReturnType<typeof condicionesQueFaltan>) =>
  `Falta completar: ${faltan.map((x) => `${x.nombre} (${x.filas.map((f) => f.texto.toLowerCase()).join(", ")})`).join("; ")}.`;

export const COSTO_FINAL = "COSTO FINAL ACORDADO";

export const porcentaje = (n: number) => `${n.toLocaleString("es-AR", { maximumFractionDigits: 2 })} %`;

/** Porcentaje de anticipo como número; null si está vacío o si se escribió un texto (antes era un campo libre). */
export function numeroAnticipo(anticipo: string): number | null {
  const n = anticipo.trim().match(/^(\d+(?:[.,]\d+)?)\s*%?$/)?.[1];
  return n ? Number(n.replace(",", ".")) : null;
}

/** Texto de una condición tal como se muestra y se exporta. */
export function textoCondicion(p: Proveedor, clave: (typeof FILAS_CONDICIONES)[number]["clave"]) {
  const n = clave === "anticipo" ? numeroAnticipo(p.anticipo) : null;
  return n == null ? p[clave] : porcentaje(n);
}

/** Preguntas para contestar en las observaciones; reemplazan a las filas Flete, Bonificación y Precio de dólar. */
const PREGUNTAS = [
  { texto: "¿Incluye flete?", clave: "flete" },
  { texto: "¿Hizo algún descuento?", clave: "bonificacion" },
  { texto: "¿Es en dólares, cómo se manejará el saldo?", clave: "dolar" },
] as const;

type ConObservaciones = { observaciones: string | null; proveedores: Proveedor[] };

function conPreguntas(c: ConObservaciones, sinRespuesta: boolean): string {
  const texto = c.observaciones ?? "";
  if (PREGUNTAS.some((q) => texto.includes(q.texto))) return texto;
  const lineas = PREGUNTAS.flatMap((q) => {
    const antes = c.proveedores.flatMap((p, i) => (p[q.clave]?.trim() ? [`${nombreProveedor(p, i)}: ${p[q.clave]!.trim()}`] : []));
    return antes.length || sinRespuesta ? [`${q.texto} ${antes.join(" · ")}`] : [];
  });
  return [texto, lineas.join("\n")].filter(Boolean).join("\n\n");
}

/** Observaciones para editar: con las preguntas ya escritas, debajo de lo que hubiera. */
export const observacionesParaEditar = (c: ConObservaciones) => conPreguntas(c, true);

/** Observaciones para mostrar y exportar: no pierde el flete, la bonificación o el dólar cargados en las filas de antes. */
export const observacionesDe = (c: ConObservaciones) => conPreguntas(c, false) || null;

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

/** Rubro o subobra de la comparativa. Es uno solo; las que se cargaron por tarea antes de ese cambio pueden tener varios. */
export const generalesDe = (tareas: TareaComparada[], campo: "rubro" | "subobra") => [...new Set(tareas.map((t) => t[campo]).filter(Boolean))];

const CONDICIONES_VACIAS: Condiciones = {
  iva: 0.21, tipo_factura: "", anticipo: "", forma_pago: "", tiempo_trabajo: "", tiempo_inicio: "", costo_final: null,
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
