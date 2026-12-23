"use client";

import { useEffect } from "react";
import Link from "next/link";

/** Lo que se ve si una pantalla falla, en lugar del aviso en inglés del sistema. El menú sigue disponible. */
export default function ErrorPantalla({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="card space-y-3">
      <h1 className="text-xl font-bold">No se pudo mostrar esta pantalla</h1>
      <p className="text-sm text-slate-600">
        Falló algo en la app. Lo que ya habías guardado sigue guardado. Probá de nuevo; si vuelve a pasar, avisá con una captura de este mensaje.
      </p>
      {error.digest && <p className="text-xs text-slate-500">Código: {error.digest}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={() => retry()}>Probar de nuevo</button>
        <Link href="/" className="btn-secondary">Ir al inicio</Link>
      </div>
    </div>
  );
}
