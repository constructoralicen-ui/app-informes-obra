"use client";

import { useState, useTransition } from "react";
import { enlacesDrive } from "@/app/documentos/acciones";
import { Ventana } from "@/components/presupuestos/Ventana";
import type { ResultadoEnlaces, TipoDocumento } from "@/lib/drive/tipos";
import { fechaHora } from "@/lib/titulos";
import { Copiar } from "./Copiar";

/** Abre los enlaces de Google Drive de un documento, para copiarlos o abrirlos. Mostrarlo solo si driveActivo(tipo). */
export function BotonDrive({ tipo, id, className = "btn-secondary" }: { tipo: TipoDocumento; id: string; className?: string }) {
  const [abierto, setAbierto] = useState(false);
  const [r, setR] = useState<ResultadoEnlaces | null>(null);
  const [cargando, iniciar] = useTransition();

  function abrir() {
    setAbierto(true);
    setR(null);
    iniciar(async () => {
      try {
        setR(await enlacesDrive(tipo, id));
      } catch {
        setR({ ok: false, mensaje: "No se pudo consultar Google Drive. Revisá la conexión y probá de nuevo." });
      }
    });
  }

  return (
    <>
      <button type="button" className={className} onClick={abrir}>📁 Google Drive</button>
      {abierto && (
        <Ventana titulo="Google Drive" onCerrar={() => setAbierto(false)}>
          {cargando && <p className="text-sm text-slate-600">Buscando el archivo. Si tiene cambios, primero se actualiza en Drive…</p>}
          {r && !r.ok && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{r.mensaje}</p>}
          {r?.ok && (
            <>
              {r.enlaces.map((e) => (
                <div key={e.formato} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-3">
                  <span className="min-w-40 flex-1">
                    <span className="block text-xs font-semibold text-slate-500">{e.formato === "pdf" ? "PDF" : "Excel"}</span>
                    <span className="break-words">{e.nombre}</span>
                  </span>
                  <Copiar texto={e.enlace} />
                  <a href={e.enlace} target="_blank" rel="noreferrer" className="btn-secondary">Abrir ↗</a>
                </div>
              ))}
              <p className="text-xs text-slate-500">
                Guardado en Drive: {fechaHora(r.guardado)} · El enlace lo puede abrir solo quien tenga acceso a esa carpeta en Google Drive
              </p>
            </>
          )}
        </Ventana>
      )}
    </>
  );
}
