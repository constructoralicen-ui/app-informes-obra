export type Rol = "admin" | "usuario";
/** Qué puede hacer un usuario en un sector de la app. */
export type Nivel = "ninguno" | "lectura" | "edicion";
export type Prioridad = "urgente" | "alta" | "normal" | "baja";

export interface Perfil {
  id: string;
  email: string;
  nombre: string | null;
  rol: Rol;
  clickup_user_id: string | null;
  /** Hasta la migración 020 habilitaba modificar los precios; ahora es acceso_precios = "edicion". */
  pres_admin?: boolean;
  /** Accesos por sector (migración 020). Se leen con accesoA, en src/lib/permisos.ts. */
  acceso_informes?: Nivel;
  acceso_partes?: Nivel;
  acceso_presupuestos?: Nivel;
  acceso_precios?: Nivel;
}

export interface Obra {
  id: string;
  nombre: string;
  direccion: string | null;
  clickup_list_id: string | null;
  indicaciones_ia: string | null;
  activa: boolean;
}

export interface ContenidoInforme {
  titulo: string;
  resumen: string;
  avance_general: string;
  hallazgos: { rubro: string; descripcion: string; severidad: "info" | "atencion" | "critico" }[];
  pendientes_y_riesgos: string[];
  observaciones_fotos: { foto: number; descripcion: string }[];
  proximos_pasos: string[];
}

export interface Tarea {
  id: string;
  informe_id: string;
  obra_id: string | null;
  titulo: string;
  /** Lo que se dijo en el audio o la nota, textual (migración 024). */
  texto_original?: string | null;
  descripcion: string | null;
  rubro: string | null;
  proveedor: string | null;
  encargado: string | null;
  encargado_id: string | null;
  prioridad: Prioridad;
  fecha_creacion: string;
  fecha_limite: string | null;
  ubicacion: string | null;
  unidad: string | null;
  cantidad: number | null;
  subobra: string | null;
  fotos: number[];
  incluir: boolean;
  clickup_task_id: string | null;
  clickup_url: string | null;
}

export const PRIORIDADES: Prioridad[] = ["urgente", "alta", "normal", "baja"];
