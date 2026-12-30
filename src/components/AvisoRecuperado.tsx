"use client";

import type { useAutoguardado } from "@/lib/useAutoguardado";

/** Avisa que se recuperó lo que había quedado sin guardar, o pregunta si después se guardó otra versión. */
export function AvisoRecuperado({ recuperado, rescate }: Pick<ReturnType<typeof useAutoguardado>, "recuperado" | "rescate">) {
  if (rescate)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
        <span className="min-w-60 flex-1">
          En este dispositivo quedaron cambios sin guardar del {new Date(rescate.hora).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}, y después se guardó otra versión. ¿Cuál usás?
        </span>
        <button type="button" onClick={rescate.usar} className="btn-primary">Recuperar mis cambios</button>
        <button type="button" onClick={rescate.descartar} className="btn-secondary">Seguir con la guardada</button>
      </div>
    );
  if (recuperado) return <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Recuperamos lo que habías cargado y no se había llegado a guardar.</p>;
  return null;
}
