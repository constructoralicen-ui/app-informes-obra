"use client";

import { borrarDocumento } from "../acciones";
import { useAccion } from "./campos";

export function BorrarDocumento({ id, nombre }: { id: string; nombre: string }) {
  const { ocupado, resultado, correr } = useAccion();
  return (
    <>
      <button type="button" className="text-red-700 hover:underline" disabled={ocupado} onClick={() => { if (confirm(`¿Borrar "${nombre}"?`)) correr(() => borrarDocumento(id)); }}>Borrar</button>
      {resultado && !resultado.ok && <span className="text-red-700">{resultado.mensaje}</span>}
    </>
  );
}
