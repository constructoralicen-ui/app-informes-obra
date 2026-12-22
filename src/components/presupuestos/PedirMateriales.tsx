"use client";

import { useState } from "react";

/** Abre el formulario de pedido de ClickUp con los datos cargados y copia el listado para pegarlo. */
export function PedirMateriales({ enlace, listado, aviso }: { enlace: string; listado: string; aviso: string | null }) {
  const [copiado, setCopiado] = useState<boolean | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <a
        href={enlace}
        target="_blank"
        rel="noreferrer"
        className="btn-primary"
        onClick={() => navigator.clipboard?.writeText(listado).then(() => setCopiado(true), () => setCopiado(false))}
      >
        🛒 Pedir materiales ↗
      </a>
      {aviso && <span className="text-xs text-amber-700">{aviso}</span>}
      {copiado && <span className="text-xs text-emerald-700" role="status">Listado copiado: si no aparece cargado, pegalo en &quot;Descripcion del Pedido&quot;.</span>}
      {copiado === false && <span className="text-xs text-amber-700" role="status">No se pudo copiar el listado: copialo a mano.</span>}
    </span>
  );
}
