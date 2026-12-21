export type Rol = "admin" | "usuario";
export type Prioridad = "urgente" | "alta" | "normal" | "baja";

export interface Perfil {
  id: string;
  email: string;
  nombre: string | null;
  rol: Rol;
  clickup_user_id: string | null;
  /** Puede usar el back de presupuestos sin ser administrador (migración 013). */
  pres_admin?: boolean;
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
  obra_id: string;
  titulo: string;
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
