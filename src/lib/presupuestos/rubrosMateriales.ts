import { parecido } from "./busqueda";
import { claveTexto } from "./texto";

/** Unidades en las que se puede comprar un material. */
export const UNIDADES_MATERIAL = ["U", "M2", "ML", "M3", "KG", "L", "BOLSA"];

/** Unidades de tareas o servicios: un material no puede tenerlas. */
const NO_MATERIAL = new Set(["DIA", "DIAS", "HS", "H", "HORA", "HORAS", "%", "GL", "GLOBAL", "MES", "MESES"]);

export const unidadInvalida = (unidad: string) => NO_MATERIAL.has(claveTexto(unidad).toUpperCase());

export interface RubroMaterial {
  id: string;
  prefijo: string;
  nombre: string;
  orden: number;
}

/** Rubro sugerido para un material nuevo: el del material más parecido que ya tiene rubro; null si no hay ninguno. */
export function rubroSugerido(nombre: string, rubros: RubroMaterial[], materiales: { nombre: string; rubro_id: string | null }[]): string | null {
  if (!claveTexto(nombre)) return null;
  let mejor: string | null = null;
  let puntaje = 0.3;
  for (const m of materiales) {
    if (!m.rubro_id) continue;
    const p = parecido(m.nombre, nombre);
    if (p > puntaje) [mejor, puntaje] = [m.rubro_id, p];
  }
  return rubros.some((r) => r.id === mejor) ? mejor : null;
}
