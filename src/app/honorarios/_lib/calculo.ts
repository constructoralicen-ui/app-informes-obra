/** Cálculos del apartado de honorarios (de prueba). Sin acceso a la base, para poder probarlos solos. */

export type TipoNovedad = "adelanto" | "viatico" | "dia" | "domingo" | "extra";
export const TIPOS_NOVEDAD: { clave: TipoNovedad; nombre: string; plural: string }[] = [
  { clave: "adelanto", nombre: "Adelanto", plural: "Adelantos" },
  { clave: "viatico", nombre: "Viático", plural: "Viáticos" },
  { clave: "dia", nombre: "Sábado", plural: "Sábados" },
  { clave: "domingo", nombre: "Domingo o feriado", plural: "Domingos y feriados" },
  { clave: "extra", nombre: "Extra", plural: "Extras" },
];

export interface Config {
  redondeo: number;
  /** Por cada sábado trabajado. */
  valor_dia: number;
  /** Desde la migración 038: por cada domingo o feriado trabajado y por cada km de viático. */
  valor_domingo?: number;
  valor_km?: number;
  iva: number;
  razones: string[];
  lista_clickup: string | null;
  campo_pago: string;
  campo_obra: string;
  campo_empresa: string;
}

export interface Colaborador {
  id: string;
  nombre: string;
  puesto: string | null;
  iva: boolean;
  ajusta: boolean;
  activo: boolean;
  /** Desde la migración 039: parte fija de su honorario que va a la oficina (0,15 = 15 %). */
  pct_oficina?: number | null;
  orden: number;
}
export interface ObraHon {
  id: string;
  nombre: string;
  grupo: string | null;
  clickup: string | null;
  fija: boolean;
  activa: boolean;
  /** Desde la migración 039: lleva siempre el IVA de quienes lo facturan, y si es la oficina. */
  iva?: boolean;
  oficina?: boolean;
  orden: number;
}
export interface Mes {
  periodo: string; // AAAA-MM-01
  estado: "abierto" | "confirmado";
  pct: number | null;
  ipc_real: number | null;
  /** Desde la migración 037: obras que se sumaron o se sacaron a mano de la planilla de este mes. */
  obras_agregadas?: string[];
  obras_quitadas?: string[];
}
export interface Honorario {
  periodo: string;
  colaborador_id: string;
  base: number;
  razon_social: string;
  iva: boolean;
}
export interface Novedad {
  id: string;
  periodo: string;
  colaborador_id: string;
  tipo: TipoNovedad;
  fecha: string | null;
  cantidad: number;
  unitario: number;
  importe: number;
  detalle: string | null;
  /** Desde la migración 038, en los viáticos: los km con los que se calculó. */
  km?: number | null;
}
export type Concepto = "honorario" | "iva";
export interface Prorrateo {
  colaborador_id: string;
  obra_id: string;
  concepto: Concepto;
  importe: number;
}
export interface Actividad {
  obra_id: string;
  cantidad: number;
  monto: number;
  detalle: Record<string, number>;
  actualizado_at: string;
}

export const centavos = (n: number) => Math.round(n * 100) / 100;
const sumar = (ns: number[]) => centavos(ns.reduce((a, b) => a + b, 0));

// ---------- Meses ----------
/** Mes a una distancia de otro: moverMes("2026-12-01", 1) = "2027-01-01". */
export function moverMes(periodo: string, n: number) {
  const [a, m] = periodo.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 10);
}
export const esPeriodo = (s: unknown): s is string => typeof s === "string" && /^20\d{2}-(0[1-9]|1[0-2])-01$/.test(s);
export function nombreMes(periodo: string) {
  const t = new Date(`${periodo}T12:00:00Z`).toLocaleDateString("es-AR", { month: "long", year: "numeric", timeZone: "UTC" }).replace(" de ", " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
/**
 * Mes que se abre: el pedido en la dirección (?mes=2026-12-01) o el que toca calcular. Los honorarios se calculan a fin de
 * mes, por mes vencido: desde el día 20 (o si ya está cargado) es el mes en curso; antes, el anterior.
 */
export function mesElegido(pedido: unknown, meses: Pick<Mes, "periodo">[], hoy = new Date()) {
  if (esPeriodo(pedido)) return pedido;
  const [a, m, d] = hoy.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).split("-");
  const actual = `${a}-${m}-01`;
  return Number(d) >= 20 || meses.some((x) => x.periodo === actual) ? actual : moverMes(actual, -1);
}
/** Los meses para elegir: los cargados, el que toca calcular con el anterior y el siguiente al último cargado. */
export function mesesParaElegir(meses: Pick<Mes, "periodo">[], periodo: string) {
  const toca = mesElegido(null, meses);
  return [...new Set([...meses.map((m) => m.periodo), periodo, toca, moverMes(toca, -1), moverMes(meses.at(-1)?.periodo ?? toca, 1)])].sort().reverse();
}
export const mesCorto = (periodo: string) => `${periodo.slice(5, 7)}/${periodo.slice(0, 4)}`;

// ---------- Ajuste mensual ----------
export const redondear = (n: number, multiplo: number) => (multiplo > 0 ? Math.round(n / multiplo) * multiplo : centavos(n));
/** El honorario anterior más el ajuste, sin redondear. */
export const ajusteExacto = (anterior: number, pct: number) => centavos(anterior * (1 + pct));
/** Honorario base del mes: el ajuste exacto, redondeado. Sin ajuste queda igual, sin redondear. */
export const ajustado = (anterior: number, pct: number, multiplo: number) => (pct ? redondear(anterior * (1 + pct), multiplo) : anterior);

const mil = (n: number) => Math.round(n * 1000) / 1000;

/** De dónde sale la estimación del IPC de un mes que todavía no se publicó. */
export const FUENTES_IPC = [
  { clave: "rem", nombre: "REM (BCRA)", dominio: "bcra.gob.ar" },
  { clave: "iprofesional", nombre: "iProfesional", dominio: "iprofesional.com" },
  { clave: "bloomberg", nombre: "Bloomberg Línea", dominio: "bloomberglinea.com" },
  { clave: "infobae", nombre: "Infobae", dominio: "infobae.com" },
  { clave: "perfil", nombre: "Perfil", dominio: "perfil.com" },
] as const;
export interface Estimacion {
  periodo: string;
  fuente: string;
  valor: number;
  url: string | null;
  detalle: string | null;
  a_mano: boolean;
  actualizado_at: string;
}

export interface Recomendacion {
  sugerido: number;
  /** El IPC del mes según `origen`. */
  estimado: number;
  /** Publicado por el INDEC, promedio de las referencias o, si no hay ninguna, promedio de los últimos publicados. */
  origen: "indec" | "referencias" | "ultimos";
  referencias: { nombre: string; ipc: number }[];
  /** Lo que se ajustó de más (+) o de menos (−) frente al IPC real en los últimos 12 meses. */
  balance: number;
}

/**
 * Ajuste recomendado: el IPC del mes, menos lo que se ajustó de más hasta ahora o más lo que se ajustó de menos. Si el IPC
 * todavía no salió, se estima con el promedio de las referencias cargadas o, sin ninguna, de los últimos tres publicados.
 */
export function recomendar(periodo: string, meses: Mes[], ipc: Record<string, number>, estimaciones: Estimacion[]): Recomendacion | null {
  const desde = moverMes(periodo, -12);
  const balance = meses
    .filter((m) => m.periodo >= desde && m.periodo < periodo && m.pct != null)
    .reduce((a, m) => {
      const real = m.ipc_real ?? ipc[m.periodo];
      return real == null ? a : a + (m.pct! - real);
    }, 0);
  const propias = FUENTES_IPC.flatMap((f) => estimaciones.filter((e) => e.periodo === periodo && e.fuente === f.clave).map((e) => ({ nombre: f.nombre, ipc: e.valor })));
  const origen = ipc[periodo] != null ? "indec" : propias.length ? "referencias" : "ultimos";
  const referencias =
    origen === "referencias" ? propias
    : (origen === "indec" ? [periodo] : Object.keys(ipc).filter((p) => p < periodo).sort().slice(-3)).map((p) => ({ nombre: mesCorto(p), ipc: ipc[p] }));
  if (!referencias.length) return null;
  const estimado = referencias.reduce((a, r) => a + r.ipc, 0) / referencias.length;
  return { sugerido: Math.max(0, mil(estimado - balance)), estimado, origen, referencias, balance: mil(balance) };
}

/** Ajuste acumulado de varios meses (compuesto): 2 % y 3 % = 5,06 %. */
export const acumulado = (pcts: number[]) => pcts.reduce((a, p) => a * (1 + p), 1) - 1;

// ---------- Orden de los colaboradores ----------
/** Desde este número, `orden` es una posición elegida a mano en la planilla; por debajo, vale el orden por puesto. */
export const ORDEN_A_MANO = 1000;
/** Por puesto y nombre, los sin puesto al final. Si se ordenaron a mano, manda ese orden y los nuevos van detrás del último de su puesto. */
export function ordenarColaboradores<T extends Pick<Colaborador, "nombre" | "puesto" | "orden">>(lista: T[]): T[] {
  const puesto = (c: T) => (c.puesto ?? "").trim().toLowerCase();
  const out = lista.filter((c) => c.orden >= ORDEN_A_MANO).sort((a, b) => a.orden - b.orden);
  const resto = lista
    .filter((c) => c.orden < ORDEN_A_MANO)
    .sort((a, b) => Number(!puesto(a)) - Number(!puesto(b)) || puesto(a).localeCompare(puesto(b), "es") || a.nombre.localeCompare(b.nombre, "es"));
  if (!out.length) return resto;
  for (const c of resto) {
    const ultimo = out.findLastIndex((x) => puesto(x) === puesto(c));
    out.splice(ultimo < 0 ? out.length : ultimo + 1, 0, c);
  }
  return out;
}

// ---------- Total de cada colaborador ----------
export interface TotalColaborador {
  base: number;
  porTipo: Record<TipoNovedad, number>;
  /** Base menos adelantos. */
  honorarios: number;
  /** Viáticos, días trabajados y extras. */
  adicionales: number;
  /** Lo que se paga este mes, sin IVA. */
  neto: number;
  /** Lo que se reparte entre las obras: el honorario completo, aunque una parte ya se haya pagado como adelanto. */
  costo: number;
  iva: number;
}
export function totalDe(h: Pick<Honorario, "colaborador_id" | "base" | "iva">, novedades: Pick<Novedad, "colaborador_id" | "tipo" | "importe">[], alicuota: number): TotalColaborador {
  const de = (t: TipoNovedad) => sumar(novedades.filter((n) => n.colaborador_id === h.colaborador_id && n.tipo === t).map((n) => n.importe));
  const porTipo = Object.fromEntries(TIPOS_NOVEDAD.map((t) => [t.clave, de(t.clave)])) as Record<TipoNovedad, number>;
  const honorarios = centavos(h.base - porTipo.adelanto);
  const adicionales = sumar([porTipo.viatico, porTipo.dia, porTipo.domingo, porTipo.extra]);
  const neto = centavos(honorarios + adicionales);
  return { base: h.base, porTipo, honorarios, adicionales, neto, costo: centavos(h.base + adicionales), iva: h.iva ? centavos(neto * alicuota) : 0 };
}

// ---------- Prorrateo ----------
/** Reparte un total según el peso de cada obra, en múltiplos de `paso`; lo que sobra del redondeo va a la de más peso. */
export function repartir(total: number, pesos: { id: string; peso: number }[], paso = 1000): Record<string, number> {
  const con = pesos.filter((p) => p.peso > 0).sort((a, b) => b.peso - a.peso);
  const suma = con.reduce((a, p) => a + p.peso, 0);
  if (!con.length || total <= 0) return {};
  const out = Object.fromEntries(con.map((p) => [p.id, Math.floor((total * p.peso) / suma / paso) * paso]));
  out[con[0].id] = centavos(out[con[0].id] + total - Object.values(out).reduce((a, b) => a + b, 0));
  return out;
}

/** Actividad de cada obra: lo que se pagó en el mes. */
export const pesosDeActividad = (actividad: Actividad[]) => new Map(actividad.map((a) => [a.obra_id, Math.max(0, a.monto)]));

/** Por nombre ("OBRA 2" antes que "OBRA 10"), con la oficina siempre al final. */
export const ordenarObras = <T extends Pick<ObraHon, "nombre" | "oficina">>(obras: T[]) =>
  [...obras].sort((a, b) => Number(!!a.oficina) - Number(!!b.oficina) || a.nombre.trim().localeCompare(b.nombre.trim(), "es", { numeric: true }));

/** Las que están todos los meses en la planilla, tengan o no pagos. */
export const siempreVisible = (o: Pick<ObraHon, "fija" | "iva" | "oficina">) => o.fija || !!o.iva || !!o.oficina;

/**
 * Reparto recomendado del honorario de un colaborador: entre las obras que maneja y tuvieron pagos en el mes, en proporción a
 * esos pagos. Las que no tuvieron quedan afuera, salvo la oficina: lleva la parte fija de esa persona (`pctOficina`) o todo, si
 * no maneja ninguna otra con pagos. Si no hay nada para repartir, no recomienda nada y se asigna a mano.
 */
export function proponer(total: number, obras: Pick<ObraHon, "id" | "oficina">[], actividad: Map<string, number>, pctOficina?: number | null) {
  const pesos = obras.map((o) => ({ id: o.id, peso: actividad.get(o.id) ?? 0 }));
  const oficina = obras.find((o) => o.oficina)?.id;
  if (!oficina || total <= 0) return repartir(total, pesos);
  const otras = pesos.filter((p) => p.id !== oficina);
  if (!otras.some((p) => p.peso > 0)) return { [oficina]: total };
  if (pctOficina == null) return repartir(total, pesos);
  const parte = Math.min(total, redondear(total * pctOficina, 1000));
  return { ...repartir(centavos(total - parte), otras), ...(parte ? { [oficina]: parte } : {}) };
}

export const clave = (obra: string, colaborador: string, concepto: Concepto) => `${obra}|${colaborador}|${concepto}`;
export type Celdas = Record<string, number>;
export const aCeldas = (filas: Prorrateo[]): Celdas => Object.fromEntries(filas.map((f) => [clave(f.obra_id, f.colaborador_id, f.concepto), f.importe]));
export function aFilas(celdas: Celdas): Prorrateo[] {
  return Object.entries(celdas).filter(([, v]) => v).map(([k, importe]) => {
    const [obra_id, colaborador_id, concepto] = k.split("|");
    return { obra_id, colaborador_id, concepto: concepto as Concepto, importe };
  });
}

export interface Columna {
  clave: string;
  colaborador_id: string;
  concepto: Concepto;
  nombre: string;
  /** Lo que tiene que quedar repartido. */
  total: number;
}
/** El IVA de cada uno, en partes iguales entre las obras marcadas para llevarlo (`obra|colaborador`), tengan o no honorario suyo. */
export function conIva(celdas: Celdas, personas: { colaborador: Pick<Colaborador, "id">; total: Pick<TotalColaborador, "iva"> }[], marcadas: Set<string>): Celdas {
  const out = Object.fromEntries(Object.entries(celdas).filter(([k]) => !k.endsWith("|iva")));
  for (const { colaborador: { id }, total } of personas) {
    const obras = [...marcadas].filter((k) => k.endsWith(`|${id}`)).map((k) => ({ id: k.split("|")[0], peso: 1 }));
    for (const [obra, v] of Object.entries(repartir(total.iva, obras, 1))) out[clave(obra, id, "iva")] = v;
  }
  return out;
}

/** Una columna por colaborador y otra para el IVA de los que lo facturan. */
export function columnasDe(personas: { colaborador: Pick<Colaborador, "id" | "nombre">; total: TotalColaborador }[]): Columna[] {
  return personas.flatMap(({ colaborador: c, total }) => {
    const base = { colaborador_id: c.id, clave: c.id };
    return [
      { ...base, concepto: "honorario" as const, nombre: c.nombre, total: total.costo },
      ...(total.iva ? [{ ...base, clave: `${c.id}-iva`, concepto: "iva" as const, nombre: `IVA ${c.nombre}`, total: total.iva }] : []),
    ];
  });
}
/** Lo que falta repartir de cada columna (negativo: se repartió de más), solo las que no cierran. */
export const diferencias = (columnas: Columna[], celdas: Celdas) =>
  columnas
    .map((c) => ({
      columna: c,
      falta: centavos(c.total - Object.entries(celdas).reduce((a, [k, v]) => (k.endsWith(`|${c.colaborador_id}|${c.concepto}`) ? a + v : a), 0)),
    }))
    .filter((d) => Math.abs(d.falta) >= 0.01);

/** Total de una obra por razón social, según a cuál factura cada colaborador. */
export function totalPorRazon(obra: string, columnas: Columna[], celdas: Celdas, razones: Record<string, string>) {
  const out: Record<string, number> = {};
  for (const c of columnas) {
    const v = celdas[clave(obra, c.colaborador_id, c.concepto)];
    if (v) out[razones[c.colaborador_id]] = centavos((out[razones[c.colaborador_id]] ?? 0) + v);
  }
  return out;
}
