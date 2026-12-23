"use client";

import { useActionState } from "react";
import { guardarDirectorio } from "@/app/comparativas/altas";
import { Aviso } from "@/components/admin/Aviso";

export function DirectorioProveedores({ lista }: { lista: string | null }) {
  const [estado, accion, guardando] = useActionState(guardarDirectorio, null);
  return (
    <form action={accion} className="card space-y-3">
      <h3 className="font-semibold">Directorio de proveedores</h3>
      <p className="text-sm text-slate-600">
        Lista de ClickUp donde cada tarea es un proveedor. Al finalizar una comparativa, los proveedores que no estén ahí
        aparecen en Configuración &gt; Contratistas y proveedores para cargar sus datos y subirlos.
      </p>
      <div className="flex flex-wrap gap-2">
        <input key={lista} name="lista" defaultValue={lista ?? ""} className="input min-w-60 flex-1" placeholder="Pegá el enlace de la lista de ClickUp" aria-label="Enlace o número de la lista" />
        <button className="btn-primary" disabled={guardando}>{guardando ? "Guardando…" : "Guardar"}</button>
      </div>
      {estado && <Aviso {...estado} />}
    </form>
  );
}
