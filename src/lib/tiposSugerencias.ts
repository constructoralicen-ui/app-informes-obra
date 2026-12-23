/** Sugerencias de la IA (migración 034): lo que apareció en los informes y no supo resolver. */

export const TIPOS_DUDA = ["marca", "palabra", "material", "tarea", "situacion"] as const;
export type TipoDuda = (typeof TIPOS_DUDA)[number];

export const NOMBRE_TIPO: Record<TipoDuda, { uno: string; varios: string }> = {
  marca: { uno: "Marca", varios: "Marcas" },
  palabra: { uno: "Palabra", varios: "Palabras" },
  material: { uno: "Material", varios: "Materiales" },
  tarea: { uno: "Tarea", varios: "Tareas" },
  situacion: { uno: "Situación", varios: "Situaciones" },
};

export interface DudaIA {
  tipo: TipoDuda;
  expresion: string;
  frase: string;
  motivo: string;
  propuesta: string;
  rubro: string;
}

export interface SugerenciaIA {
  id: string;
  created_at: string;
  tipo: TipoDuda;
  expresion: string;
  motivo: string | null;
  propuesta: string | null;
  rubro: string | null;
  estado: "pendiente" | "incorporada" | "descartada";
  respuesta: string | null;
  ia_sugerencias_usos: {
    informe_id: string;
    frase: string | null;
    informes: { titulo: string | null; created_at: string; obras: { nombre: string } | null } | null;
  }[];
}

const limpio = (s: string) => s.replace(/\s+/g, " ").replace(/"/g, "'").trim();

/** Renglón que se agrega a las indicaciones, como los que se escriben a mano. Null si no dice nada. */
export function renglonIndicacion(d: {
  expresion: string;
  significado: string;
  rubro: string;
  vinculo: { tipo: "tarea" | "material"; nombre: string } | null;
}): string | null {
  const partes = [
    limpio(d.significado),
    d.vinculo && `${d.vinculo.tipo === "tarea" ? "tarea de la planilla madre" : "material del preciario"} "${limpio(d.vinculo.nombre)}"`,
    limpio(d.rubro) && `rubro ${limpio(d.rubro)}`,
  ].filter(Boolean);
  const expresion = limpio(d.expresion);
  return expresion && partes.length ? `- "${expresion}" = ${partes.join("; ")}` : null;
}
