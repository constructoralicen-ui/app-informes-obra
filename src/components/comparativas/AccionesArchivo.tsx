"use client";

import { useState } from "react";
import { CompartirPdf } from "@/components/CompartirPdf";
import { BotonDrive } from "@/components/drive/BotonDrive";

/** Descargar en Excel o PDF y compartir. "Precios Licen" es interno: se puede dejar afuera antes de mandarla a un proveedor. */
export function AccionesArchivo({ id, bloqueado = false, drive = false }: { id: string; bloqueado?: boolean; drive?: boolean }) {
  const [conLicen, setConLicen] = useState(true);
  const consulta = conLicen ? "" : "?licen=no";
  return (
    <div className={`flex flex-wrap items-center gap-2 ${bloqueado ? "pointer-events-none opacity-50" : ""}`}>
      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={conLicen} onChange={(e) => setConLicen(e.target.checked)} className="accent-[#1ab6ce]" />
        Incluir Precios Licen
      </label>
      <CompartirPdf url={`/api/comparativas/${id}/pdf${consulta}`} />
      <a href={`/api/comparativas/${id}/excel${consulta}`} download className="btn-secondary">⬇ Descargar Excel</a>
      {drive && <BotonDrive tipo="comparativa" id={id} />}
    </div>
  );
}
