"use client";

import { useActionState } from "react";
import { importarGuia, type ResultadoGuia } from "@/app/acciones";

export function ImportarGuia({ ultima }: { ultima: string | null }) {
  const [estado, accion, cargando] = useActionState<ResultadoGuia, FormData>(importarGuia, null);
  return (
    <form action={accion} className="card space-y-3">
      <h3 className="font-semibold">Importar guía de lenguaje de obra (Excel)</h3>
      <p className="text-sm text-slate-600">
        Subí la planilla guía completada. Reemplaza la guía anterior; tus indicaciones escritas a mano no se tocan.
        De acá salen también las listas desplegables de las tareas (SubObra, Rubro, Unidad, Encargado). En la hoja
        Encargados, una columna &quot;Mail&quot; con el mail de cada usuario hace que sus informes queden a su nombre, y si agregás una columna &quot;Contraseña&quot;, se crea el usuario de cada encargado que todavía no tenga uno (la contraseña no se guarda en la app).
        {ultima && ` Última importación: ${new Date(ultima).toLocaleString("es-AR", { dateStyle: "medium", timeStyle: "short" })}.`}
      </p>
      <input type="file" name="archivo" accept=".xlsx" className="input" />
      <button className="btn-primary" disabled={cargando}>{cargando ? "Importando..." : "Importar guía"}</button>
      {estado && (
        <p className={`rounded-xl p-3 text-sm ${estado.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
          {estado.mensaje}
        </p>
      )}
    </form>
  );
}
