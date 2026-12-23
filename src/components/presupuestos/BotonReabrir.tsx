"use client";

import { useState, useTransition } from "react";
import type { Resultado } from "@/app/configuracion/precios/acciones-materiales";

/** Vuelve a pendiente una tarea nueva o un precio sugerido que se había rechazado. */
export function BotonReabrir({ id, accion }: { id: string; accion: (f: FormData) => Promise<Resultado> }) {
  const [error, setError] = useState("");
  const [guardando, iniciar] = useTransition();
  const reabrir = () =>
    iniciar(async () => {
      const datos = new FormData();
      datos.set("id", id);
      datos.set("accion", "reabrir");
      const r = await accion(datos).catch(() => ({ ok: false as const, mensaje: "No se pudo guardar. Probá de nuevo." }));
      setError(r.ok ? "" : r.mensaje);
    });
  return (
    <span className="text-xs">
      {error && <span role="alert" className="mr-2 text-red-700">{error}</span>}
      <button type="button" onClick={reabrir} disabled={guardando} className="text-celeste hover:underline">Volver a pendiente</button>
    </span>
  );
}
