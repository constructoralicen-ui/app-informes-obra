import Link from "next/link";
import { ARCHIVOS, type TipoArchivo } from "@/lib/archivos";

/** Por qué no se importó. Si el archivo es de otra pestaña, lleva hasta ahí. */
export function ErrorImportacion({ mensaje, corresponde }: { mensaje: string; corresponde?: TipoArchivo }) {
  return (
    <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
      {mensaje}{" "}
      {corresponde && <Link href={ARCHIVOS[corresponde].href} className="font-semibold underline">Ir a {ARCHIVOS[corresponde].nombre}</Link>}
    </p>
  );
}
