export type TipoDocumento = "presupuesto" | "comparativa" | "informe" | "parte";
export type Formato = "pdf" | "xlsx";

export const NOMBRE_TIPO: Record<TipoDocumento, string> = {
  presupuesto: "Presupuestos",
  comparativa: "Comparativas",
  informe: "Informes de visita",
  parte: "Partes semanales",
};

/** Lo único que se guarda solo en Drive, al finalizarse. El resto se guarda cuando alguien toca "Guardar en Drive". */
export const seGuardaSolo = (tipo: TipoDocumento) => tipo === "comparativa";

export const SIN_CERRAR = "El PDF se guarda en Drive cuando la comparativa se finaliza con un ganador elegido.";

/** Mensaje de un error para mostrar en pantalla. */
export function errorDe(e: unknown) {
  const m = e instanceof Error ? e.message : "error desconocido";
  const tabla = m.match(/permission denied for (?:table|view) (\w+)/)?.[1];
  return tabla ? `La app no tiene permiso para leer ${tabla} en Supabase: falta ejecutar la migración 032_permisos_drive.sql.` : m;
}

export interface CarpetaDrive {
  id: string;
  nombre: string;
}

export interface EnlaceDrive {
  formato: Formato;
  nombre: string;
  enlace: string;
}

export type ResultadoEnlaces = { ok: true; enlaces: EnlaceDrive[]; guardado: string; aviso?: string } | { ok: false; mensaje: string };
