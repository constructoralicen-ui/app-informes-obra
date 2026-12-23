import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Las tipografías del PDF se leen del disco en el servidor: incluirlas en la función.
  outputFileTracingIncludes: {
    "/api/informes/[id]/pdf": ["./src/lib/pdf-fuentes/**"],
    "/api/obras/[id]/pdf": ["./src/lib/pdf-fuentes/**"],
    "/api/presupuestos/[id]/pdf": ["./src/lib/pdf-fuentes/**"],
    "/api/comparativas/[id]/pdf": ["./src/lib/pdf-fuentes/**"],
    // Las acciones de estas pantallas (y el procesamiento de partes) arman el PDF para guardarlo en Google Drive
    "/api/informes/[id]/procesar": ["./src/lib/pdf-fuentes/**"],
    "/admin/drive": ["./src/lib/pdf-fuentes/**"],
    "/presupuestos/**": ["./src/lib/pdf-fuentes/**"],
    "/comparativas/**": ["./src/lib/pdf-fuentes/**"],
    "/informes/**": ["./src/lib/pdf-fuentes/**"],
  },
  // El Excel madre de Presupuestos se sube con una Server Action (pesa más que el límite de 1 MB).
  experimental: { serverActions: { bodySizeLimit: "8mb" } },
  // La carga rápida se eliminó: los accesos directos ya instalados en los celulares van a Obras.
  redirects: async () => [{ source: "/captura", destination: "/obras", permanent: false }],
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
