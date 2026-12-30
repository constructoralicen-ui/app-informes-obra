import type { Pendientes } from "@/lib/pendientes";

export interface Seccion {
  href: string;
  texto: string;
  /** Título de la pantalla, si no alcanza con el nombre del menú. */
  titulo?: string;
  detalle: string;
  /** Solo para administradores; el resto también es para quienes tienen Precios en edición. */
  admin?: boolean;
  /** Qué pendientes se muestran al lado del nombre. */
  aviso?: keyof Pendientes;
}

/** El menú de Configuración. Una pantalla nueva se suma acá. */
const GRUPOS: { nombre: string; icono: string; secciones: Seccion[] }[] = [
  {
    nombre: "Por aprobar",
    icono: "✅",
    secciones: [
      { href: "/configuracion/aprobar/obras-nuevas", texto: "Obras nuevas", titulo: "Obras nuevas y vinculaciones", detalle: "Listas y opciones nuevas de ClickUp, para sumar o vincular", admin: true, aviso: "obras" },
      { href: "/configuracion/aprobar/tareas-nuevas", texto: "Tareas nuevas", detalle: "Tareas que no estaban en la planilla madre", aviso: "tareas" },
      { href: "/configuracion/aprobar/precios-sugeridos", texto: "Precios sugeridos", detalle: "Precios que propusieron los usuarios", aviso: "precios" },
      { href: "/configuracion/aprobar/altas-clickup", texto: "Contratistas y proveedores", titulo: "Contratistas y proveedores nuevos", detalle: "Los de las comparativas que no están en ClickUp", aviso: "altas" },
    ],
  },
  {
    nombre: "Precios",
    icono: "💲",
    secciones: [
      { href: "/configuracion/precios/planilla-madre", texto: "Planilla madre", detalle: "Rubros y tareas, con sus precios" },
      { href: "/configuracion/precios/preciario", texto: "Preciario de materiales", detalle: "Precio de cada material y en qué tareas se usa" },
      { href: "/configuracion/precios/materiales", texto: "Materiales por tarea", detalle: "Cuánto material lleva cada tarea" },
      { href: "/configuracion/precios/ajuste", texto: "Ajuste mensual e índices", detalle: "UOCRA, CAC, ICC e IPC, y el ajuste del mes" },
    ],
  },
  {
    nombre: "Proveedores",
    icono: "🚚",
    secciones: [
      { href: "/configuracion/proveedores", texto: "Directorio de proveedores", detalle: "Datos de cada proveedor, los mismos que en ClickUp" },
    ],
  },
  {
    nombre: "Obras y usuarios",
    icono: "🏗️",
    secciones: [
      { href: "/configuracion/obras", texto: "Obras", detalle: "Crear obras y cambiar sus datos", admin: true },
      { href: "/configuracion/usuarios", texto: "Usuarios y permisos", detalle: "Qué sectores y obras usa cada uno", admin: true },
    ],
  },
  {
    nombre: "Importar archivos",
    icono: "📥",
    secciones: [
      { href: "/configuracion/importar/planilla-madre", texto: "Planilla madre", titulo: "Importar planilla madre", detalle: "Rubros, tareas, consumos y precios" },
      { href: "/configuracion/importar/preciario", texto: "Preciario de materiales", titulo: "Importar preciario de materiales", detalle: "Solo precios de materiales" },
      { href: "/configuracion/importar/guia", texto: "Guía de lenguaje de obra", titulo: "Importar guía de lenguaje de obra", detalle: "Cómo se habla en obra, para la IA", admin: true },
    ],
  },
  {
    nombre: "Conexiones",
    icono: "🔌",
    secciones: [
      { href: "/configuracion/obras-clickup", texto: "Obras con ClickUp", detalle: "Qué lista de ClickUp usa cada obra", admin: true },
      { href: "/configuracion/clickup", texto: "ClickUp", detalle: "Sincronización, dudas de los partes y directorio de proveedores", admin: true },
      { href: "/configuracion/google-drive", texto: "Google Drive", detalle: "Cuenta y carpetas para documentos y fotos", admin: true },
      { href: "/configuracion/google-fotos", texto: "Google Fotos", detalle: "Álbum de cada obra para las fotos de los partes", admin: true },
    ],
  },
  {
    nombre: "Sistema",
    icono: "⚙️",
    secciones: [
      { href: "/configuracion/enlaces", texto: "Enlaces rápidos", detalle: "Formularios y páginas que se abren desde el inicio", admin: true },
      { href: "/configuracion/ia", texto: "Indicaciones para la IA", detalle: "Cómo querés que cargue las tareas, y lo que no supo resolver", admin: true, aviso: "ia" },
      { href: "/configuracion/consumo", texto: "Consumo y espacio", detalle: "Uso de la IA y espacio ocupado", admin: true },
      { href: "/configuracion/prueba-informes", texto: "Comparar costo de informes", detalle: "El mismo informe con opciones más económicas de la IA", admin: true },
      { href: "/honorarios", texto: "Honorarios (prueba)", detalle: "Ajuste mensual, novedades y prorrateo por obra", admin: true },
    ],
  },
];

export const gruposConfiguracion = (esAdmin: boolean) =>
  GRUPOS.map((g) => ({ ...g, secciones: g.secciones.filter((s) => esAdmin || !s.admin) })).filter((g) => g.secciones.length);
export type GrupoConfiguracion = ReturnType<typeof gruposConfiguracion>[number];
