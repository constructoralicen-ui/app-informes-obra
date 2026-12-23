"use client";

import { useState } from "react";
import { guardarIndicacionesGenerales } from "@/app/acciones";

/** Cuadro de indicaciones. Si una sugerencia agrega un renglón mientras se escribe, lo suma sin perder lo escrito. */
export function IndicacionesIA({ valor }: { valor: string }) {
  const [texto, setTexto] = useState(valor);
  const [previo, setPrevio] = useState(valor);
  if (valor !== previo) {
    setPrevio(valor);
    setTexto(texto === previo || !valor.startsWith(previo) ? valor : texto + valor.slice(previo.length));
  }
  return (
    <form action={guardarIndicacionesGenerales} className="card space-y-3">
      <p className="text-sm text-slate-600">
        Escribí con tus palabras cómo se habla en obra y cómo querés que se carguen las tareas. Se usa en todos los informes.
      </p>
      <textarea
        name="valor"
        aria-label="Indicaciones para la IA"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        className="input min-h-48 font-mono text-xs"
        placeholder={"Ejemplos:\n- \"Durlock\" o \"placa\" = rubro Construcción en seco\n- \"Metros\" de pared o piso = unidad m2; \"metros\" de zócalo o caño = ml\n- \"El Tano\" es el encargado Juan Pérez\n- Si se habla de pérdidas de agua, prioridad urgente"}
      />
      <button className="btn-primary">Guardar indicaciones</button>
    </form>
  );
}
