"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { borrarInforme } from "@/app/acciones";

/** Botón para eliminar un informe (pide confirmación). */
export function EliminarInforme(props: { id: string; obraId: string | null; volver?: boolean; chico?: boolean; enClickUp?: boolean }) {
  const router = useRouter();
  const [ocupado, start] = useTransition();
  function eliminar() {
    const aviso = props.enClickUp ? "\n\nLas tareas que ya están en ClickUp quedan allá; si querés, borralas en ClickUp." : "";
    if (!confirm(`¿Eliminar este informe con sus fotos, audios y tareas? No se puede deshacer.${aviso}`)) return;
    start(async () => {
      const r = await borrarInforme(props.id, props.obraId);
      if (!r.ok) {
        alert(r.mensaje);
        return;
      }
      if (props.volver) router.push(props.obraId ? `/obras/${props.obraId}` : "/obras");
      else router.refresh();
    });
  }
  return props.chico ? (
    <button
      type="button"
      onClick={eliminar}
      disabled={ocupado}
      title="Eliminar informe"
      aria-label="Eliminar informe"
      className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
    >
      {ocupado ? "…" : "🗑"}
    </button>
  ) : (
    <button type="button" onClick={eliminar} disabled={ocupado} className="btn-secondary text-red-600">
      {ocupado ? "Eliminando..." : "🗑 Eliminar informe"}
    </button>
  );
}
