import JSZip from "jszip";
import type { TipoArchivo } from "@/lib/archivos";
import { claveTexto } from "@/lib/presupuestos/texto";

/** Nombres de las hojas de un Excel, sin leer su contenido y sin prefijo FT-/BK-. */
async function hojasDe(datos: ArrayBuffer): Promise<string[]> {
  try {
    const libro = await (await JSZip.loadAsync(datos)).file("xl/workbook.xml")?.async("string");
    return [...(libro ?? "").matchAll(/<(?:\w+:)?sheet\b[^>]*?\sname="([^"]*)"/g)].map((m) => claveTexto(m[1]).replace(/^(ft|bk)\s*-\s*/, ""));
  } catch {
    throw new Error("no es un Excel .xlsx o .xlsm. Si es un .xls viejo, guardalo como .xlsx y volvé a subirlo.");
  }
}

/** Para avisar cuando se sube un archivo en la pestaña de otro: la pestaña que le corresponde, o null si va bien o no se reconoce. */
export async function archivoDeOtraPestana(datos: ArrayBuffer, esperado: TipoArchivo): Promise<TipoArchivo | null> {
  const hojas = await hojasDe(datos);
  const tiene: Record<TipoArchivo, boolean> = {
    madre: hojas.some((h) => /^(lista madre|planilla madre|planilla actualizada(\.2)?)$/.test(h)),
    guia: hojas.some((h) => ["obras", "subobras", "encargados", "unidades", "glosario"].includes(h)),
    // La planilla madre trae su propio preciario: también se puede subir en esa pestaña para actualizar solo eso
    preciario: hojas.some((h) => h.includes("preciario")),
  };
  if (tiene[esperado]) return null;
  return (["madre", "guia", "preciario"] as const).find((t) => tiene[t]) ?? null;
}
