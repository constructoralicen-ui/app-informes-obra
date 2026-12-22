/** Los Excel que la app usa como base de datos. Cada uno tiene su pestaña en Importar archivos. */
export const ARCHIVOS = {
  madre: { nombre: "Planilla madre", href: "/importar" },
  preciario: { nombre: "Preciario de materiales", href: "/importar/preciario" },
  guia: { nombre: "Guía de lenguaje de obra", href: "/importar/guia" },
} as const;
export type TipoArchivo = keyof typeof ARCHIVOS;

export const mensajeOtraPestana = (t: TipoArchivo) => `No se importó nada: este archivo es "${ARCHIVOS[t].nombre}" y va en otra pestaña.`;
