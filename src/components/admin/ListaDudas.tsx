"use client";

import { useActionState } from "react";
import { guardarListaDudas } from "@/app/configuracion/clickup/acciones";
import { Aviso } from "@/components/admin/Aviso";

/** Lista de ClickUp para las dudas de los partes. `children` dice cuál se está usando. */
export function ListaDudas({ lista, children }: { lista: string | null; children: React.ReactNode }) {
  const [estado, accion, guardando] = useActionState(guardarListaDudas, null);
  return (
    <form action={accion} className="card space-y-3">
      <h3 className="font-semibold">Dudas de los partes semanales</h3>
      <p className="text-sm text-slate-600">
        Lista de ClickUp donde entran las dudas para la semana próxima. Cada parte crea una tarea en estado Trabado, con sus dudas como subtareas
        y quien lo cargó como Encargado. Si la dejás vacía, se usa Tareas Generales.
      </p>
      {children}
      <div className="flex flex-wrap gap-2">
        <input key={lista} name="lista" defaultValue={lista ?? ""} className="input min-w-60 flex-1" placeholder="Pegá el enlace de la lista de ClickUp" aria-label="Enlace o número de la lista para las dudas" />
        <button className="btn-primary" disabled={guardando}>{guardando ? "Guardando…" : "Guardar"}</button>
      </div>
      {estado && <Aviso {...estado} />}
    </form>
  );
}
