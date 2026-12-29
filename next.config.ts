import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Las tipografías del PDF se leen del disco en el servidor: incluirlas en la función.
  outputFileTracingIncludes: {
    // Molde de la planilla madre con macros
    "/api/presupuestos/madre/excel-macros": ["./src/lib/presupuestos/molde/**"],
    "/api/informes/[id]/pdf": ["./src/lib/pdf-fuentes/**"],
    "/api/obras/[id]/pdf": ["./src/lib/pdf-fuentes/**"],
    "/api/presupuestos/[id]/pdf": ["./src/lib/pdf-fuentes/**"],
    "/api/comparativas/[id]/pdf": ["./src/lib/pdf-fuentes/**"],
    // Las acciones de estas pantallas (y el procesamiento de informes y los avisos de ClickUp) arman el PDF para guardarlo en Google Drive
    "/api/informes/[id]/procesar": ["./src/lib/pdf-fuentes/**"],
    "/api/clickup/webhook": ["./src/lib/pdf-fuentes/**"],
    "/obras/**": ["./src/lib/pdf-fuentes/**"],
    "/configuracion/**": ["./src/lib/pdf-fuentes/**"],
    "/presupuestos/**": ["./src/lib/pdf-fuentes/**"],
    "/comparativas/**": ["./src/lib/pdf-fuentes/**"],
    "/informes/**": ["./src/lib/pdf-fuentes/**"],
    "/honorarios/**": ["./src/lib/pdf-fuentes/**"],
  },
  // El Excel madre de Presupuestos se sube con una Server Action (pesa más que el límite de 1 MB).
  experimental: { serverActions: { bodySizeLimit: "8mb" } },
  redirects: async () =>
    Object.entries({
      // La carga rápida se eliminó: los accesos directos ya instalados en los celulares van a Obras.
      "/captura": "/obras",
      // Administración, back de presupuestos, importaciones y Drive se juntaron en Configuración.
      "/admin": "/configuracion/obras",
      "/admin/usuarios": "/configuracion/usuarios",
      "/admin/ia": "/configuracion/ia",
      "/admin/clickup": "/configuracion/clickup",
      "/admin/drive": "/configuracion/google-drive",
      "/admin/consumo": "/configuracion/consumo",
      "/presupuestos/admin": "/configuracion/precios/planilla-madre",
      "/presupuestos/admin/materiales": "/configuracion/precios/materiales",
      "/presupuestos/admin/preciario": "/configuracion/precios/preciario",
      "/presupuestos/admin/ajustes": "/configuracion/precios/ajuste",
      "/presupuestos/admin/tareas-nuevas": "/configuracion/aprobar/tareas-nuevas",
      "/presupuestos/admin/precios-sugeridos": "/configuracion/aprobar/precios-sugeridos",
      "/importar": "/configuracion/importar/planilla-madre",
      "/importar/preciario": "/configuracion/importar/preciario",
      "/importar/guia": "/configuracion/importar/guia",
      "/drive": "/documentos",
    }).map(([source, destination]) => ({ source, destination, permanent: false })),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
