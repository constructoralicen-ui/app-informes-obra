/** Los Excel que la app usa como base de datos. Cada uno se sube desde su pantalla, en Configuración. */
export const ARCHIVOS = {
  madre: { nombre: "Planilla madre", href: "/configuracion/importar/planilla-madre" },
  preciario: { nombre: "Preciario de materiales", href: "/configuracion/importar/preciario" },
  guia: { nombre: "Guía de lenguaje de obra", href: "/configuracion/importar/guia" },
} as const;
export type TipoArchivo = keyof typeof ARCHIVOS;

export const mensajeOtraPestana = (t: TipoArchivo) => `No se importó nada: este archivo es "${ARCHIVOS[t].nombre}" y se sube en otra pantalla.`;
