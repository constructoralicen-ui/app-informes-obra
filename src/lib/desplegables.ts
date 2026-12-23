import { buscarCampo, campoContratista, normalizar, obtenerCampos, opcionesDe, type CampoClickUp } from "@/lib/clickup";
import type { OpcionesGuia } from "@/lib/guia";
import { createAdminClient } from "@/lib/supabase/server";

/** Cuánto se reutilizan los campos ya leídos, para no consultar a ClickUp en cada pantalla. */
const VIGENCIA = 60_000;
const leidos = new Map<string, { hasta: number; campos: Promise<CampoClickUp[]> }>();

function camposRecientes(lista: string) {
  const antes = leidos.get(lista);
  if (antes && antes.hasta > Date.now()) return antes.campos;
  const campos = obtenerCampos(lista, AbortSignal.timeout(4000));
  leidos.set(lista, { hasta: Date.now() + VIGENCIA, campos });
  campos.catch(() => leidos.delete(lista));
  return campos;
}

/** Listas de ClickUp de todas las obras, con la preferida primero. Sin permisos: solo para leer sus campos. */
async function listasDeObras(preferida: string | null): Promise<string[]> {
  const { data, error } = await createAdminClient().from("obras").select("clickup_list_id").not("clickup_list_id", "is", null).order("nombre");
  if (error) throw new Error(error.message);
  return [...new Set([preferida, ...data.map((o) => o.clickup_list_id as string)])].filter((x): x is string => !!x);
}

/**
 * Opciones del desplegable de contratistas. Es el mismo en todas las listas de obra: se lee de la primera que
 * responda y lo tenga, empezando por la preferida. Si no se indica otra forma de leer, siempre consulta a ClickUp.
 */
export async function contratistasDeClickUp(
  preferida: string | null,
  leer: (lista: string) => Promise<CampoClickUp[]> = (lista) => obtenerCampos(lista, AbortSignal.timeout(8000)),
): Promise<string[]> {
  const listas = await listasDeObras(preferida);
  if (!listas.length) throw new Error("ninguna obra tiene lista de ClickUp (se cargan en Configuración > Obras con ClickUp)");
  let parecido: CampoClickUp | undefined; // sin un campo "Contratista", sirve el desplegable "Proveedor"
  let fallo: unknown;
  let fallos = 0;
  for (const lista of listas) {
    try {
      const campo = campoContratista(await leer(lista));
      if (campo && normalizar(campo.name).startsWith("contratista")) return opcionesDe(campo);
      parecido ??= campo;
    } catch (e) {
      fallo = e;
      if (++fallos === 3) break; // ClickUp no está respondiendo: no insistir con todas las listas
    }
  }
  if (parecido) return opcionesDe(parecido);
  if (fallo) throw fallo;
  throw new Error("ninguna lista de obra tiene un desplegable de contratistas");
}

/** Contratistas para elegir en una pantalla, en orden alfabético. Vacío si ClickUp no responde enseguida. */
export async function contratistasParaElegir(preferida: string | null): Promise<string[]> {
  const nombres = await Promise.race([
    contratistasDeClickUp(preferida, camposRecientes).catch((e) => {
      console.error("No se pudieron leer los contratistas de ClickUp", e);
      return [];
    }),
    new Promise<string[]>((r) => setTimeout(() => r([]), 5000)),
  ]);
  return [...new Set(nombres.map((n) => n.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
}

/**
 * Opciones para los desplegables de la app tal como están hoy en ClickUp, así lo que se agrega allá aparece solo.
 * La guía Excel completa lo que ClickUp no dice (a qué obra va cada subobra y el mail de cada encargado) y es el
 * respaldo si ClickUp no responde o la lista no tiene el campo. Sin lista propia, usa la de otra obra.
 */
export async function opcionesVigentes(guia: OpcionesGuia, listaObra: string | null | undefined): Promise<OpcionesGuia> {
  let campos: CampoClickUp[] | null = null;
  try {
    for (const lista of listaObra ? [listaObra] : (await listasDeObras(null)).slice(0, 3)) {
      campos = await camposRecientes(lista).catch((e) => {
        console.error(`No se pudieron leer los desplegables de la lista ${lista} de ClickUp`, e);
        return null;
      });
      if (campos) break;
    }
  } catch (e) {
    console.error("No se pudieron buscar las listas de ClickUp", e);
  }
  if (!campos) return guia;
  const vigentes = campos;
  const deClickUp = (clave: "rubro" | "subobra" | "unidad" | "encargado") => opcionesDe(buscarCampo(vigentes, clave));
  const combinar = <T extends { nombre: string }>(nombres: string[], guardadas: T[], nueva: (nombre: string) => T): T[] =>
    nombres.length
      ? nombres.flatMap((nombre) => {
          const iguales = guardadas.filter((g) => normalizar(g.nombre) === normalizar(nombre));
          return iguales.length ? iguales.map((g) => ({ ...g, nombre })) : [nueva(nombre)];
        })
      : guardadas;
  const rubros = deClickUp("rubro");
  const unidades = deClickUp("unidad");
  return {
    rubros: rubros.length ? rubros : guia.rubros,
    unidades: unidades.length ? unidades : guia.unidades,
    subobras: combinar(deClickUp("subobra"), guia.subobras, (nombre) => ({ nombre, obra: null })),
    encargados: combinar(deClickUp("encargado"), guia.encargados, (nombre) => ({ nombre, mail: null })),
  };
}
