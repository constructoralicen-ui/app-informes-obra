import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CAMPOS_ENVIO,
  campoContratista,
  campoLlamado,
  cargarCampo,
  completarTareaClickUp,
  contextoLista,
  crearTareaClickUp,
  crearTareaInforme,
  idPresupuesto,
  nombresDeTareas,
  normalizar,
  obtenerCampos,
  opcionExacta,
  renombrarTareaClickUp,
  type CampoClickUp,
  type ValorCampo,
} from "@/lib/clickup";
import { leerContratistas } from "@/lib/contratistas";
import { contratistasDeClickUp } from "@/lib/desplegables";
import { camposFicha, leerFicha, valorAEscribir, type CampoFicha } from "@/lib/fichas";
import { pesos } from "@/lib/presupuestos/formato";
import { opcionUnica } from "@/lib/presupuestos/parecidas";
import { claveTexto } from "@/lib/presupuestos/texto";
import type { Tarea } from "@/lib/tipos";
import { nombreEnClickUp, observacionesDe, precioTotal, totalesDe } from "./calculo";
import type { ComparativaDB, TareaDB } from "./datos";

/** Clave de `ajustes` con el ID de la lista de ClickUp que es el directorio de proveedores. */
export const CLAVE_DIRECTORIO = "clickup_lista_proveedores";

export type TipoAlta = "contratista" | "proveedor";

const errorDe = (e: unknown) => (e instanceof Error ? e.message : "error");

export async function listaDirectorio(supabase: SupabaseClient): Promise<string | null> {
  const { data } = await supabase.from("ajustes").select("valor").eq("clave", CLAVE_DIRECTORIO).maybeSingle();
  return data?.valor || null;
}

/** Nombres contra los que se compara cada tipo de alta. Tira error si no se puede leer ClickUp o falta configurarlo. */
export async function nombresEnClickUp(admin: SupabaseClient, tipo: TipoAlta, listaObra: string | null = null): Promise<string[]> {
  if (tipo === "proveedor") {
    const lista = await listaDirectorio(admin);
    if (!lista) throw new Error("falta vincular el directorio de proveedores en Configuración > ClickUp");
    return nombresDeTareas(lista);
  }
  return contratistasDeClickUp(listaObra);
}

export const estaEn = (nombre: string, nombres: string[]) => nombres.some((n) => normalizar(n) === normalizar(nombre));

/**
 * Compara el ganador con los contratistas de ClickUp y todos los proveedores con el directorio. Los que faltan
 * (o los que no se pudieron comparar) quedan en Configuración > Contratistas y proveedores. Usa el cliente admin: verificar permisos antes.
 */
export async function registrarAltas(admin: SupabaseClient, c: ComparativaDB, autorId: string): Promise<string[]> {
  const nombres = c.proveedores.filter((p) => !p.licen && p.nombre.trim()).map((p) => p.nombre.trim());
  const ganador = c.proveedores.find((p) => p.id === c.ganador_id)?.nombre.trim();
  const avisos: string[] = [];

  const registrar = async (tipo: TipoAlta, buscados: string[]) => {
    let existentes: string[] | null = null;
    try {
      existentes = await nombresEnClickUp(admin, tipo, c.obras?.clickup_list_id ?? null);
    } catch (e) {
      avisos.push(`No se pudo comparar con los ${tipo === "contratista" ? "contratistas" : "proveedores"} de ClickUp: ${errorDe(e)}.`);
    }
    const faltan = [...new Map(buscados.filter((n) => !existentes || !estaEn(n, existentes)).map((n) => [normalizar(n), n])).entries()].filter(([clave]) => clave);
    if (!faltan.length) return;
    // Ni los que ya esperan ni los que el administrador descartó
    const { data: vistos, error: e1 } = await admin.from("comp_altas_clickup").select("clave").eq("tipo", tipo).in("estado", ["pendiente", "descartado"]).in("clave", faltan.map(([k]) => k));
    if (e1) throw new Error(e1.message);
    const nuevos = faltan.filter(([clave]) => !vistos?.some((v) => v.clave === clave));
    if (!nuevos.length) return;
    const { error } = await admin.from("comp_altas_clickup").insert(
      nuevos.map(([clave, nombre]) => ({
        tipo, nombre, clave,
        parecido: existentes ? opcionUnica(nombre, existentes) : null,
        comparado: !!existentes,
        comparativa_id: c.id, obra_id: c.obra_id, autor_id: autorId,
      })),
    );
    if (error) throw new Error(error.message);
    if (existentes) avisos.push(`${tipo === "contratista" ? "Contratista nuevo" : nuevos.length > 1 ? "Proveedores nuevos" : "Proveedor nuevo"}, en Configuración > Contratistas y proveedores para agregar a ClickUp: ${nuevos.map(([, n]) => n).join(", ")}.`);
  };

  const fallo = (e: unknown) => avisos.push(`No se pudo anotar qué falta agregar a ClickUp: ${errorDe(e)}`);
  if (ganador) await registrar("contratista", [ganador]).catch(fallo);
  // Un contratista vinculado ya está en el directorio, aunque ahí figure con otro nombre
  const { vinculos } = await leerContratistas(admin).catch(() => ({ vinculos: {} as Record<string, string> }));
  const sinVincular = nombres.filter((n) => !vinculos[claveTexto(n)]);
  if (sinVincular.length) await registrar("proveedor", sinVincular).catch(fallo);
  return avisos;
}

export type ResultadoEnvio = { ok: boolean; mensaje: string; avisos: string[] };

/** Lo que se completa antes de enviar: los campos Presupuesto y Pago de la lista de la obra. */
export interface CamposEnvio {
  campos: CampoFicha[];
  /** Lo que ya tiene la tarea principal, si la comparativa se había enviado. */
  valores: Record<string, string>;
  /** Los que no se pueden cargar desde la app, y por qué. */
  avisos: string[];
}

function camposDeEnvio(campos: CampoClickUp[]) {
  const avisos: string[] = [];
  const elegidos: { campo: CampoClickUp; ficha: CampoFicha }[] = [];
  for (const nombre of CAMPOS_ENVIO) {
    const campo = campoLlamado(campos, nombre);
    if (!campo) {
      avisos.push(`La lista de la obra no tiene un campo "${nombre}" en ClickUp.`);
      continue;
    }
    const [ficha] = camposFicha([campo]);
    if (ficha.editable) elegidos.push({ campo, ficha });
    else avisos.push(`El campo "${campo.name}" es de un tipo que la app no puede cargar (${campo.type}): completalo en ClickUp.`);
  }
  return { elegidos, avisos };
}

/** Los campos para completar antes de enviar, con sus opciones leídas de ClickUp en el momento. */
export async function camposParaEnviar(c: ComparativaDB): Promise<CamposEnvio> {
  const lista = c.obras?.clickup_list_id;
  if (!lista) throw new Error("Esta obra no tiene lista de ClickUp configurada. Cargala en Configuración > Obras con ClickUp.");
  const [campos, ficha] = await Promise.all([obtenerCampos(lista), c.clickup_task_id ? leerFicha(c.clickup_task_id) : null]);
  const { elegidos, avisos } = camposDeEnvio(campos);
  return { campos: elegidos.map((e) => e.ficha), valores: Object.fromEntries(elegidos.map(({ campo }) => [campo.id, ficha?.valores[campo.id] ?? ""])), avisos };
}

/**
 * Sube la comparativa a ClickUp: una tarea "PRESUPUESTO …" con todas las tareas como subtareas, de tipo Presupuesto.
 * `completados` son los valores de Presupuesto y Pago (por id de campo): obligatorios, y van solo en la tarea principal. Las que ya estaban se actualizan. Usa el cliente admin: verificar permisos antes.
 */
export async function enviarComparativa(admin: SupabaseClient, c: ComparativaDB, tareas: TareaDB[], origen: string, completados: Record<string, string>): Promise<ResultadoEnvio> {
  const falla = (mensaje: string): ResultadoEnvio => ({ ok: false, mensaje, avisos: [] });
  const lista = c.obras?.clickup_list_id;
  const ganador = c.proveedores.find((p) => p.id === c.ganador_id);
  if (c.estado !== "finalizada" || !ganador) return falla("Primero finalizá la comparativa con su proveedor ganador.");
  if (!lista) return falla("Esta obra no tiene lista de ClickUp configurada. Cargala en Configuración > Obras con ClickUp.");

  // Reserva el envío: dos a la vez duplicarían las tareas. Si uno quedó cortado, se libera a los 5 minutos.
  const reservar = () => admin.from("comp_comparativas").update({ clickup_enviando_at: new Date().toISOString() }).eq("id", c.id);
  let { data: reservada, error: eReserva } = await reservar().is("clickup_enviando_at", null).select("clickup_task_id");
  if (!eReserva && !reservada?.length)
    ({ data: reservada, error: eReserva } = await reservar().lt("clickup_enviando_at", new Date(Date.now() - 5 * 60_000).toISOString()).select("clickup_task_id"));
  if (eReserva) return falla(`No se pudo enviar: ${eReserva.message}`);
  if (!reservada?.length) return falla("Esta comparativa ya se está enviando a ClickUp. Esperá un momento.");

  try {
    const avisos: string[] = [];
    const [contexto, tipoId, { data: mapa }] = await Promise.all([
      contextoLista(lista),
      idPresupuesto(),
      admin.from("ajustes").select("valor").eq("clave", "mapa_obras").maybeSingle(),
    ]);
    const { elegidos } = camposDeEnvio(contexto.campos);
    const principales: ValorCampo[] = [];
    for (const { campo } of elegidos) {
      const texto = completados[campo.id]?.trim();
      const v = texto ? valorAEscribir(campo, texto) : null;
      if (!v) return falla(texto ? `Lo cargado en "${campo.name}" no es válido.` : `Falta completar "${campo.name}".`);
      principales.push({ id: campo.id, ...v });
    }
    if (tipoId == null) avisos.push('En ClickUp no existe el tipo de tarea "Presupuesto": quedaron como tareas comunes.');
    let obra = c.obras!.nombre;
    try {
      obra = (JSON.parse(mapa?.valor ?? "{}") as Record<string, string>)[obra] ?? obra;
    } catch {}

    const nombre = nombreEnClickUp(c.nombre);
    const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
    const errores: string[] = [];
    let padre = reservada[0].clickup_task_id as string | null;
    if (padre) {
      await renombrarTareaClickUp(padre, nombre);
      for (const v of principales)
        await cargarCampo(padre, v).catch((e) => errores.push(`"${contexto.campos.find((x) => x.id === v.id)?.name}": ${errorDe(e)}`));
    } else {
      const subobras = [...new Set(tareas.map((t) => t.subobra).filter(Boolean))];
      const tot = totalesDe(tareas, ganador);
      const observaciones = observacionesDe(c);
      const t = await crearTareaInforme(
        lista,
        {
          titulo: nombre, obra, subobra: subobras.length === 1 ? subobras[0] : null, fecha: hoy, tipoId, camposExtra: principales,
          descripcion: [
            `Proveedor ganador: ${ganador.nombre}`,
            `Total sin impuestos: ${pesos(tot.neto)}`,
            `Total IVA incluido: ${pesos(tot.total)}`,
            ganador.costo_final != null ? `Costo final acordado: ${pesos(ganador.costo_final)}` : "",
            observaciones ? `\nObservaciones: ${observaciones}` : "",
            `\nComparativa completa: ${origen}/comparativas/${c.id}`,
          ].filter(Boolean).join("\n"),
        },
        contexto,
      );
      padre = t.id;
      const { error } = await admin.from("comp_comparativas").update({ clickup_task_id: t.id, clickup_url: t.url }).eq("id", c.id);
      if (error) throw new Error(error.message);
    }

    const campo = campoContratista(contexto.campos);
    const contratista = campo ? opcionExacta(campo, ganador.nombre) : null;
    const repetidos = new Set<string>();
    let creadas = 0;
    let actualizadas = 0;
    for (const t of tareas) {
      const precio = t.precios[ganador.id];
      const tarea: Tarea = {
        id: t.id, informe_id: "", obra_id: c.obra_id ?? "", titulo: t.nombre,
        descripcion: [
          `Proveedor: ${ganador.nombre}`,
          precio ? `Precio unitario sin IVA: ${pesos(precio)}` : "Sin precio de este proveedor",
          precio && t.cantidad ? `Precio total sin IVA: ${pesos(precioTotal(t, ganador.id))}` : "",
        ].filter(Boolean).join("\n"),
        rubro: t.rubro || null, proveedor: null, encargado: null, encargado_id: null, prioridad: "normal",
        fecha_creacion: hoy, fecha_limite: null, ubicacion: null, unidad: t.unidad || null, cantidad: t.cantidad,
        subobra: t.subobra || null, fotos: [], incluir: true, clickup_task_id: t.clickup_task_id, clickup_url: null,
      };
      try {
        const datos = { obra, contexto, camposExtra: contratista ? [contratista] : [] };
        let suyos: string[];
        if (t.clickup_task_id) {
          suyos = (await completarTareaClickUp(t.clickup_task_id, tarea, datos)).avisos;
          actualizadas++;
        } else {
          const r = await crearTareaClickUp(lista, tarea, { ...datos, encargadoClickUpId: null, parent: padre, tipoId });
          suyos = r.avisos;
          const { error } = await admin.from("comp_tareas").update({ clickup_task_id: r.id, clickup_url: r.url }).eq("id", t.id);
          if (error) throw new Error(`se creó en ClickUp pero no quedó anotada en la app (${error.message})`);
          creadas++;
        }
        // El mismo aviso (por ejemplo, la obra que no está en el desplegable) se repite en todas: va una sola vez
        for (const a of suyos) {
          if (!repetidos.has(a)) avisos.push(`${t.nombre}: ${a}`);
          repetidos.add(a);
        }
      } catch (e) {
        errores.push(`${t.nombre}: ${errorDe(e)}`);
      }
    }
    const partes = [creadas && `${creadas} ${creadas === 1 ? "tarea enviada" : "tareas enviadas"}`, actualizadas && `${actualizadas} ${actualizadas === 1 ? "actualizada" : "actualizadas"}`].filter(Boolean);
    return errores.length
      ? { ok: false, mensaje: `${partes.join(" y ") || "No se envió ninguna tarea"}. Fallaron ${errores.length}; volvé a enviar para completarlas.`, avisos: [...errores, ...avisos] }
      : { ok: true, mensaje: `${partes.join(" y ")} en ClickUp dentro de "${nombre}".`, avisos };
  } catch (e) {
    return falla(`No se pudo enviar a ClickUp: ${errorDe(e)}`);
  } finally {
    await admin.from("comp_comparativas").update({ clickup_enviando_at: null }).eq("id", c.id);
  }
}
