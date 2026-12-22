"use client";

import { useActionState } from "react";
import { importarGuia, type ResultadoGuia } from "@/app/acciones";
import { ErrorImportacion } from "@/components/importar/ErrorImportacion";

export function ImportarGuia() {
  const [estado, accion, cargando] = useActionState<ResultadoGuia, FormData>(importarGuia, null);
  return (
    <form action={accion} className="card space-y-3">
      <h2 className="text-lg font-semibold">Subir la guía</h2>
      <input type="file" name="archivo" required aria-label="Excel de la guía" accept=".xlsx" className="input" />
      <button className="btn-primary" disabled={cargando}>{cargando ? "Importando..." : "Importar guía"}</button>
      {estado && !estado.ok && <ErrorImportacion {...estado} />}
      {estado?.ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{estado.mensaje}</p>}
    </form>
  );
}
