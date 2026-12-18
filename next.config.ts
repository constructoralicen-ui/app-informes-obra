import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Las tipografías del PDF se leen del disco en el servidor: incluirlas en la función.
  outputFileTracingIncludes: {
    "/api/informes/[id]/pdf": ["./src/lib/pdf-fuentes/**"],
    "/api/obras/[id]/pdf": ["./src/lib/pdf-fuentes/**"],
  },
  /* config options here */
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
