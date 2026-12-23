export type TipoDocumento = "presupuesto" | "comparativa" | "informe" | "parte";
export type Formato = "pdf" | "xlsx";

export const NOMBRE_TIPO: Record<TipoDocumento, string> = {
  presupuesto: "Presupuestos",
  comparativa: "Comparativas",
  informe: "Informes de visita",
  parte: "Partes semanales",
};

export interface CarpetaDrive {
  id: string;
  nombre: string;
}

export interface EnlaceDrive {
  formato: Formato;
  nombre: string;
  enlace: string;
}

export type ResultadoEnlaces = { ok: true; enlaces: EnlaceDrive[]; guardado: string } | { ok: false; mensaje: string };
