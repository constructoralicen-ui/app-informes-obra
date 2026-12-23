/** Tipos de las sugerencias de precio que hacen los usuarios (migración 024). */

export type SectorSugerencia = "presupuesto" | "informe" | "parte" | "comparativa";
export type TipoSugerencia = "tarea" | "material";

/** Tarea de la planilla madre o material del preciario al que se le puede sugerir otro precio. */
export interface ItemCatalogo {
  tipo: TipoSugerencia;
  id: string;
  nombre: string;
  unidad: string;
  rubro: string;
  /** false: el usuario no tiene acceso a consultar precios, así que no se le muestra el actual. */
  ve_precio: boolean;
  /** Precio de materiales de la tarea, o el del material. Sin IVA. */
  material: number | null;
  mano_obra: number | null;
}

export interface SugerenciaPendiente {
  precio_material: number | null;
  precio_mano_obra: number | null;
  motivo: string | null;
}

export const NOMBRE_SECTOR: Record<SectorSugerencia, string> = {
  presupuesto: "Presupuesto",
  informe: "Informe",
  parte: "Parte semanal",
  comparativa: "Comparativa",
};

/** Mensaje de un error de la base. Si falta la función o la tabla, avisa qué migración ejecutar. */
export const errorMigracion024 = (e: { code?: string; message: string }) =>
  ["PGRST202", "PGRST204", "PGRST205", "42P01", "42703"].includes(e.code ?? "") ? "Falta ejecutar la migración 024 en Supabase." : e.message;
