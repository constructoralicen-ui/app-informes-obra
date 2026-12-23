"use client";

import { useActionState } from "react";
import { correrPrueba } from "@/app/configuracion/prueba-informes/acciones";

export function BotonPrueba({ informes, texto }: { informes: string[]; texto: string }) {
  const [estado, accion, corriendo] = useActionState(correrPrueba, null);
  return (
    <form action={accion} className="space-y-2">
      {informes.map((id) => (
        <input key={id} type="hidden" name="informe" value={id} />
      ))}
      <button className="btn-primary" disabled={corriendo}>{corriendo ? "Armando los informes de prueba…" : texto}</button>
      {corriendo && <p className="text-sm text-slate-500">Puede tardar unos minutos. No cierres esta pantalla.</p>}
      {estado?.errores.map((e) => <p key={e} className="text-sm text-red-600">{e}</p>)}
    </form>
  );
}
