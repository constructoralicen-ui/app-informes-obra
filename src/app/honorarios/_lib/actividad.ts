import { campoLlamado, llamar, normalizar, obtenerCampos, opcionesDe, opcionExacta, textoCampo, type CampoClickUp } from "@/lib/clickup";
import { centavos, type Config } from "./calculo";

type Tarea = { id: string; custom_item_id?: number | null; status?: { type?: string }; custom_fields?: (CampoClickUp & { value?: unknown })[] };
export interface PagosDeObra {
  /** El nombre de la obra en ClickUp. */
  nombre: string;
  cantidad: number;
  monto: number;
  /** Importe por empresa. */
  detalle: Record<string, number>;
}

export const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

/** Todas las opciones del campo Obra de la lista. */
export async function obrasDeClickUp(config: Config) {
  if (!config.lista_clickup) throw new Error("Falta indicar la lista de ClickUp en Configuración > Valores generales.");
  const obras = opcionesDe(campoLlamado(await obtenerCampos(config.lista_clickup, AbortSignal.timeout(20_000)), config.campo_obra));
  if (!obras.length) throw new Error(`El campo "${config.campo_obra}" de ClickUp no tiene obras.`);
  return obras;
}

/** Los tipos de tarea que son pagos, por su número en el ClickUp de la empresa. Quedan afuera Planificación, Presupuesto, Acopios y Pedido Urgencia. */
const TIPOS_DE_PAGO: Record<number, string> = {
  0: "Tarea", 3: "Respuesta del formulario", 1002: "Compra de obra", 1004: "Caja chica", 1005: "Pago avance MDO", 1006: "Neteo NC 100%", 1007: "NC parcial", 1009: "Pedido de mat.",
};
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const POR_VEZ = 4;

/**
 * Pagos del mes por obra: las tareas del Integrador de costos con importe en Pago que cumplen los cinco filtros: Empresa (las
 * razones sociales configuradas), Año y Mes de Pago del mes que se calcula, tipo de tarea y estado terminado o cerrado. Las
 * notas de crédito son importes negativos y se restan.
 */
export async function pagosDelMes(config: Config, periodo: string): Promise<{ obras: PagosDeObra[]; avisos: string[] }> {
  const lista = config.lista_clickup;
  if (!lista) throw new Error("Falta indicar la lista de ClickUp en Configuración > Valores generales.");
  const campos = await obtenerCampos(lista, AbortSignal.timeout(20_000));
  const [pago, obra, empresa, anio, mes] = [config.campo_pago, config.campo_obra, config.campo_empresa, "Año", "Mes de Pago"].map((nombre) => {
    const campo = campoLlamado(campos, nombre);
    if (!campo) throw new Error(`La lista de ClickUp no tiene un campo "${nombre}".`);
    return campo;
  });
  const [a, m] = periodo.split("-");
  const filtros = ([[anio, a], [mes, MESES[Number(m) - 1]]] as const).map(([campo, nombre]) => {
    const opcion = opcionExacta(campo, nombre);
    if (!opcion) throw new Error(`En ClickUp, el campo "${campo.name}" no tiene la opción ${nombre}. Agregala ahí y volvé a traer los pagos.`);
    return { field_id: campo.id, operator: "=", value: opcion.value };
  });
  // include_timl: casi todas las tareas del Integrador están ahí como lista adicional; sin esto ClickUp no las devuelve
  const consulta = new URLSearchParams({ include_closed: "true", subtasks: "true", include_timl: "true", custom_fields: JSON.stringify(filtros) });
  const leer = (pagina: number) => llamar<{ tasks: Tarea[]; last_page?: boolean }>(`/list/${lista}/task?${consulta}&page=${pagina}`, { signal: AbortSignal.timeout(45_000) });
  // "LICEN" vale para "Licen SRL"
  const propias = config.razones.map((r) => ` ${normalizar(r)} `);

  const obras = new Map<string, PagosDeObra>();
  const sinObra = { cantidad: 0, monto: 0 };
  const sinEmpresa = { cantidad: 0, monto: 0 };
  const vistas = new Set<string>();
  // Varias páginas a la vez: de a una, un mes tarda mucho más
  for (let desde = 0, ultima = false; !ultima; desde += POR_VEZ) {
    const paginas = await Promise.all(Array.from({ length: POR_VEZ }, (_, i) => leer(desde + i)));
    ultima = paginas.some((p) => !p.tasks.length || (p.last_page ?? p.tasks.length < 100));
    for (const t of paginas.flatMap((p) => p.tasks)) {
      if (vistas.has(t.id)) continue;
      vistas.add(t.id);
      if (!((t.custom_item_id ?? 0) in TIPOS_DE_PAGO) || !["done", "closed"].includes(t.status?.type ?? "")) continue;
      const valor = (campo: CampoClickUp) => t.custom_fields?.find((c) => c.id === campo.id);
      const monto = Number(valor(pago)?.value ?? 0);
      if (!monto) continue;
      const texto = (campo: CampoClickUp) => { const c = valor(campo); return (c && textoCampo(c)?.trim()) || null; };
      const deQuien = texto(empresa);
      const sumar = (x: { cantidad: number; monto: number }) => { x.cantidad++; x.monto = centavos(x.monto + monto); };
      if (!deQuien) { sumar(sinEmpresa); continue; }
      if (!propias.some((r) => ` ${normalizar(deQuien)} `.includes(r))) continue;
      const nombre = texto(obra);
      if (!nombre) { sumar(sinObra); continue; }
      const o = obras.get(nombre) ?? { nombre, cantidad: 0, monto: 0, detalle: {} };
      sumar(o);
      o.detalle[deQuien] = centavos((o.detalle[deQuien] ?? 0) + monto);
      obras.set(nombre, o);
    }
  }
  const aviso = (x: { cantidad: number; monto: number }, falta: string) =>
    x.cantidad ? [`No se cuentan ${pesos(x.monto)} de ClickUp sin ${falta} cargada (${x.cantidad} ${x.cantidad === 1 ? "pago" : "pagos"}).`] : [];
  const avisos = [...aviso(sinObra, "la obra"), ...aviso(sinEmpresa, "la empresa")];
  return { obras: [...obras.values()], avisos };
}
