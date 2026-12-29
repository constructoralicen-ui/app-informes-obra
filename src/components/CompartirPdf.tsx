"use client";

import { useState } from "react";
import { CompartirConFotos } from "@/components/CompartirConFotos";
import { bajar, obtenerPdf } from "@/lib/archivosWeb";

/** Descarga el PDF y, en el celular, permite compartirlo (WhatsApp, mail, etc.). */
export function CompartirPdf({ informeId, url, compacto = false, vertical = false, conFotos = false }: {
  informeId?: string;
  url?: string;
  compacto?: boolean;
  /** Compacto: en el celular, un botón debajo del otro. */
  vertical?: boolean;
  /** Partes semanales: al compartir ofrece también las fotos originales y el nombre de la obra. */
  conFotos?: boolean;
}) {
  const [ocupado, setOcupado] = useState<"compartir" | "descargar" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [ventana, setVentana] = useState(false);
  const obtener = () => obtenerPdf(url ?? `/api/informes/${informeId}/pdf`);

  // Dentro de una lista plegable: el botón no tiene que abrir/cerrar la lista
  const frenar = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  async function compartir() {
    setError(null);
    if (conFotos && informeId) return setVentana(true);
    setOcupado("compartir");
    try {
      const archivo = await obtener();
      if (navigator.canShare?.({ files: [archivo] })) {
        try {
          await navigator.share({ files: [archivo], title: archivo.name });
        } catch (e) {
          // Si el PDF tardó en armarse, el celular a veces no deja compartir: se descarga
          if (e instanceof DOMException && e.name === "NotAllowedError") bajar(archivo);
          else throw e;
        }
      } else {
        bajar(archivo);
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setError(e instanceof Error ? e.message : "Error");
    } finally {
      setOcupado(null);
    }
  }

  async function descargar() {
    setError(null);
    setOcupado("descargar");
    try {
      bajar(await obtener());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setOcupado(null);
    }
  }

  const conSusFotos = ventana && informeId && <CompartirConFotos informeId={informeId} onCerrar={() => setVentana(false)} />;

  if (compacto) {
    return (
      <span className={`flex shrink-0 items-center gap-1 ${vertical ? "max-sm:flex-col" : ""}`}>
        <button
          className="rounded-lg border border-slate-300 bg-panel px-2 py-1 text-sm hover:border-slate-400 disabled:opacity-50"
          title={conFotos ? "Compartir PDF y fotos" : "Compartir PDF"}
          onClick={(e) => { frenar(e); compartir(); }}
          disabled={!!ocupado}
        >
          {ocupado === "compartir" ? "⏳" : "📤"}
        </button>
        <button
          className="rounded-lg border border-slate-300 bg-panel px-2 py-1 text-sm hover:border-slate-400 disabled:opacity-50"
          title="Descargar PDF"
          onClick={(e) => { frenar(e); descargar(); }}
          disabled={!!ocupado}
        >
          {ocupado === "descargar" ? "⏳" : "⬇"}
        </button>
        {error && <span className="text-xs text-red-600">!</span>}
        {conSusFotos}
      </span>
    );
  }

  return (
    <>
      <button className="btn-secondary" onClick={compartir} disabled={!!ocupado}>
        {ocupado === "compartir" ? "Armando PDF..." : conFotos ? "📤 Compartir PDF y fotos" : "📤 Compartir PDF"}
      </button>
      <button className="btn-secondary" onClick={descargar} disabled={!!ocupado}>
        {ocupado === "descargar" ? "Armando PDF..." : "⬇ Descargar PDF"}
      </button>
      {error && <span className="self-center text-sm text-red-600">{error}</span>}
      {conSusFotos}
    </>
  );
}
