import { campoLlamado, llamar, normalizar, obtenerCampos, opcionesDe, textoCampo, type CampoClickUp } from "@/lib/clickup";
import { centavos, moverMes, type Config } from "./calculo";

type Tarea = { id: string; custom_fields?: (CampoClickUp & { value?: unknown })[] };
export interface PagosDeObra {
  /** El nombre de la obra en ClickUp. */
  nombre: string;
  cantidad: number;
  monto: number;
  /** Importe por empresa. */
  detalle: Record<string, number>;
}

const inicio = (periodo: string) => new Date(`${periodo}T00:00:00-03:00`).getTime();
const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

/** Todas las opciones del campo Obra de la lista. */
export async function obrasDeClickUp(config: Config) {
  if (!config.lista_clickup) throw new Error("Falta indicar la lista de ClickUp en Configuración > Valores generales.");
  const obras = opcionesDe(campoLlamado(await obtenerCampos(config.lista_clickup, AbortSignal.timeout(20_000)), config.campo_obra));
  if (!obras.length) throw new Error(`El campo "${config.campo_obra}" de ClickUp no tiene obras.`);
  return obras;
}

/**
 * Pagos del mes por obra: las tareas del Integrador de costos creadas en el mes, con importe en Pago y cuya Empresa es una de
 * las razones sociales configuradas. Las notas de crédito son importes negativos y se restan.
 */
export async function pagosDelMes(config: Config, periodo: string): Promise<{ obras: PagosDeObra[]; avisos: string[] }> {
  const lista = config.lista_clickup;
  if (!lista) throw new Error("Falta indicar la lista de ClickUp en Configuración > Valores generales.");
  const campos = await obtenerCampos(lista, AbortSignal.timeout(20_000));
  const [pago, obra, empresa] = [config.campo_pago, config.campo_obra, config.campo_empresa].map((nombre) => {
    const campo = campoLlamado(campos, nombre);
    if (!campo) throw new Error(`La lista de ClickUp no tiene un campo "${nombre}".`);
    return campo;
  });
  // "LICEN" vale para "Licen SRL"
  const propias = config.razones.map((r) => ` ${normalizar(r)} `);

  const obras = new Map<string, PagosDeObra>();
  const sinObra = { cantidad: 0, monto: 0 };
  const sinEmpresa = { cantidad: 0, monto: 0 };
  const vistas = new Set<string>();
  for (let pagina = 0, ultima = false; !ultima; pagina++) {
    // include_timl: casi todas las tareas del Integrador están ahí como lista adicional; sin esto ClickUp no las devuelve
    const { tasks, last_page } = await llamar<{ tasks: Tarea[]; last_page?: boolean }>(
      `/list/${lista}/task?page=${pagina}&include_closed=true&subtasks=true&include_timl=true&date_created_gt=${inicio(periodo) - 1}&date_created_lt=${inicio(moverMes(periodo, 1))}`,
      { signal: AbortSignal.timeout(45_000) },
    );
    ultima = !tasks.length || (last_page ?? tasks.length < 100);
    for (const t of tasks) {
      if (vistas.has(t.id)) continue;
      vistas.add(t.id);
      const valor = (campo: CampoClickUp) => t.custom_fields?.find((c) => c.id === campo.id);
      const monto = Number(valor(pago)?.value ?? 0);
      if (!monto) continue;
      const texto = (campo: CampoClickUp) => { const c = valor(campo); return (c && textoCampo(c)?.trim()) || null; };
      const deQuien = texto(empresa);
      const sumar = (a: { cantidad: number; monto: number }) => { a.cantidad++; a.monto = centavos(a.monto + monto); };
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
  const aviso = (a: { cantidad: number; monto: number }, falta: string) =>
    a.cantidad ? [`No se cuentan ${pesos(a.monto)} de ClickUp sin ${falta} cargada (${a.cantidad} ${a.cantidad === 1 ? "pago" : "pagos"}).`] : [];
  const avisos = [...aviso(sinObra, "la obra"), ...aviso(sinEmpresa, "la empresa")];
  return { obras: [...obras.values()], avisos };
}
