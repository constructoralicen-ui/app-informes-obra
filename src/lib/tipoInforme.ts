export type TipoInforme = "visita" | "semanal";

/** Nombre y colores de cada tipo: Informe de visita (naranja) / Parte semanal (verde azulado). */
export const TIPOS: Record<TipoInforme, { nombre: string; plural: string; boton: string; chip: string; header: string; borde: string }> = {
  visita: {
    nombre: "Informe de visita",
    plural: "Informes de visita",
    boton: "bg-orange-600 text-white hover:bg-orange-700",
    chip: "bg-orange-100 text-orange-800",
    header: "from-navy-oscuro to-orange-900",
    borde: "border-orange-300",
  },
  semanal: {
    nombre: "Parte semanal",
    plural: "Partes semanales",
    boton: "bg-teal-600 text-white hover:bg-teal-700",
    chip: "bg-teal-100 text-teal-800",
    header: "from-navy-oscuro to-teal-200",
    borde: "border-teal-300",
  },
};

export const tipoDe = (v: unknown): TipoInforme => (v === "semanal" ? "semanal" : "visita");
