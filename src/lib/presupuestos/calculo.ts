/** Cálculos del presupuesto: subtotales por rubro, incidencia, IVA y listado de materiales. */

export type Vista = "ambos" | "material" | "mano_obra";

export const NOMBRE_VISTA: Record<Vista, string> = {
  ambos: "Materiales + mano de obra",
  material: "Solo materiales",
  mano_obra: "Solo mano de obra",
};

export interface Item {
  key: string; // id local (no se guarda)
  tarea_id: string | null;
  tarea_nueva_id: string | null;
  rubro_id: string | null;
  rubro_codigo: string | null;
  rubro_nombre: string | null;
  rubro_orden: number;
  nombre: string;
  unidad: string;
  precio_material: number;
  precio_mano_obra: number;
  ubicacion: string;
  cantidad: number | null;
  orden: number;
}

export interface ConsumoMaterial {
  tarea_id: string;
  unidad_tarea: string; // el consumo es por esta unidad de la tarea
  /** Unidades que tuvo antes la tarea: 1 de esas = factor de las actuales. */
  unidades_anteriores?: { unidad: string; factor: number }[];
  material_id: string;
  material: string;
  unidad: string;
  consumo: number;
  desperdicio: number;
  precio: number | null; // del preciario de materiales
}

export const precioUnitario = (i: Pick<Item, "precio_material" | "precio_mano_obra">, vista: Vista) =>
  vista === "material" ? Number(i.precio_material) : vista === "mano_obra" ? Number(i.precio_mano_obra) : Number(i.precio_material) + Number(i.precio_mano_obra);

export const subtotalMaterial = (i: Item) => Number(i.cantidad ?? 0) * Number(i.precio_material);
export const subtotalManoObra = (i: Item) => Number(i.cantidad ?? 0) * Number(i.precio_mano_obra);
export const totalItem = (i: Item, vista: Vista) =>
  vista === "material" ? subtotalMaterial(i) : vista === "mano_obra" ? subtotalManoObra(i) : subtotalMaterial(i) + subtotalManoObra(i);

export interface GrupoRubro {
  clave: string;
  codigo: string;
  nombre: string;
  items: (Item & { codigo: string })[];
  subtotal: number;
  incidencia: number;
}

/** Agrupa los ítems por rubro (en el orden de la madre) y numera cada uno como 06.01, 06.02… */
export function agrupar(items: Item[], vista: Vista) {
  const orden = [...items].sort((a, b) => a.rubro_orden - b.rubro_orden || a.orden - b.orden || a.nombre.localeCompare(b.nombre));
  const grupos: GrupoRubro[] = [];
  for (const it of orden) {
    const clave = it.rubro_id ?? it.rubro_nombre ?? "sin-rubro";
    let g = grupos.find((x) => x.clave === clave);
    if (!g) {
      g = { clave, codigo: it.rubro_codigo ?? "", nombre: it.rubro_nombre ?? "Sin rubro", items: [], subtotal: 0, incidencia: 0 };
      grupos.push(g);
    }
    g.items.push({ ...it, codigo: `${g.codigo || "XX"}.${String(g.items.length + 1).padStart(2, "0")}` });
    g.subtotal += totalItem(it, vista);
  }
  const neto = grupos.reduce((a, g) => a + g.subtotal, 0);
  grupos.forEach((g) => (g.incidencia = neto ? g.subtotal / neto : 0));
  return { grupos, neto };
}

export function totales(items: Item[], vista: Vista, iva: number) {
  const { neto } = agrupar(items, vista);
  const montoIva = neto * iva;
  return {
    material: items.reduce((a, i) => a + subtotalMaterial(i), 0),
    manoObra: items.reduce((a, i) => a + subtotalManoObra(i), 0),
    neto,
    iva: montoIva,
    total: neto + montoIva,
  };
}

/** Consumo por unidad del ítem, o null si su unidad no es la de la tarea ni una que haya tenido antes. */
function consumoEn(c: ConsumoMaterial, unidad: string): number | null {
  const u = unidad.toUpperCase();
  if (c.unidad_tarea.toUpperCase() === u) return Number(c.consumo);
  const anterior = c.unidades_anteriores?.find((x) => x.unidad.toUpperCase() === u);
  return anterior ? Number(c.consumo) * anterior.factor : null;
}

const ENTERAS = new Set(["U", "BOLSA", "KG", "L"]);

export interface LineaMaterial {
  /** Material del preciario; null en las "Provisión de…", que salen de la tarea. */
  material_id: string | null;
  material: string;
  unidad: string;
  calculada: number;
  comprar: number;
  /** Precio unitario del preciario (o el de la tarea, en las "Provisión de…"); null si no tiene. */
  precio: number | null;
  subtotal: number | null;
}

/**
 * Listado de materiales: cantidad de cada tarea × consumo × (1 + desperdicio), sumado por material.
 * Si en el presupuesto la tarea tiene una unidad que no es la de la planilla madre (ni la que tenía antes de
 * cambiarla desde la app), sus consumos no se aplican.
 * Las tareas "Provisión de…" que no tienen desglose pasan directo como material (igual que en el Excel).
 */
export function listadoMateriales(items: Item[], consumos: ConsumoMaterial[]): LineaMaterial[] {
  const suma = new Map<string, LineaMaterial>();
  const sumar = (material_id: string | null, material: string, unidad: string, cantidad: number, precio: number | null) => {
    if (!cantidad) return;
    const k = `${material.toLowerCase()}|${unidad}`;
    const l = suma.get(k) ?? { material_id, material, unidad, calculada: 0, comprar: 0, precio, subtotal: null };
    if (l.precio == null && precio != null) l.precio = precio;
    l.calculada += cantidad;
    suma.set(k, l);
  };
  for (const it of items) {
    const cant = Number(it.cantidad ?? 0);
    if (!cant) continue;
    const propios = it.tarea_id
      ? consumos.filter((c) => c.tarea_id === it.tarea_id).flatMap((c) => {
          const consumo = consumoEn(c, it.unidad);
          return consumo == null ? [] : [{ ...c, consumo }];
        })
      : [];
    if (propios.length) {
      for (const c of propios) sumar(c.material_id, c.material, c.unidad.toUpperCase(), cant * c.consumo * (1 + Number(c.desperdicio)), c.precio == null ? null : Number(c.precio));
    } else if (/^provisión de /i.test(it.nombre)) {
      const nombre = it.nombre.slice("provisión de ".length);
      sumar(null, nombre.charAt(0).toUpperCase() + nombre.slice(1), it.unidad, cant, Number(it.precio_material) || null);
    }
  }
  return [...suma.values()]
    .map((l) => {
      const comprar = ENTERAS.has(l.unidad) ? Math.ceil(l.calculada - 1e-9) : Math.ceil(l.calculada * 100 - 1e-9) / 100;
      return { ...l, comprar, subtotal: l.precio == null ? null : comprar * l.precio };
    })
    .sort((a, b) => a.material.localeCompare(b.material, "es"));
}

/** Costo estimado de los materiales que tienen precio, y cuántos no tienen. */
export const costoMateriales = (lineas: LineaMaterial[]) => ({
  total: lineas.reduce((a, l) => a + (l.subtotal ?? 0), 0),
  sinPrecio: lineas.filter((l) => l.precio == null).length,
});

export const nombrePresupuesto = (p: { titulo: string | null; obra_nombre?: string | null; obras?: { nombre: string } | null }) =>
  p.titulo?.trim() || "Sin nombre";

export const obraDe = (p: { obra_nombre?: string | null; obras?: { nombre: string } | null }) =>
  p.obras?.nombre ?? p.obra_nombre ?? null;
