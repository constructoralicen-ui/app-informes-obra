"use client";

import { useState } from "react";

/** Descarga el PDF y, en el celular, permite compartirlo (WhatsApp, mail, etc.). */
export function CompartirPdf({ informeId, url, compacto = false, vertical = false }: {
  informeId?: string;
  url?: string;
  compacto?: boolean;
  /** Compacto: en el celular, un botón debajo del otro. */
  vertical?: boolean;
}) {
  const [ocupado, setOcupado] = useState<"compartir" | "descargar" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function obtener() {
    const res = await fetch(url ?? `/api/informes/${informeId}/pdf`);
    if (!res.ok) throw new Error("No se pudo generar el PDF");
    const nombre = res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "informe.pdf";
    return new File([await res.blob()], nombre, { type: "application/pdf" });
  }

  // Dentro de una lista plegable: el botón no tiene que abrir/cerrar la lista
  const frenar = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  async function compartir() {
    setError(null);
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

  function bajar(archivo: File) {
    const url = URL.createObjectURL(archivo);
    const a = document.createElement("a");
    a.href = url;
    a.download = archivo.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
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

  if (compacto) {
    return (
      <span className={`flex shrink-0 items-center gap-1 ${vertical ? "max-sm:flex-col" : ""}`}>
        <button
          className="rounded-lg border border-slate-300 bg-panel px-2 py-1 text-sm hover:border-slate-400 disabled:opacity-50"
          title="Compartir PDF"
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
      </span>
    );
  }

  return (
    <>
      <button className="btn-secondary" onClick={compartir} disabled={!!ocupado}>
        {ocupado === "compartir" ? "Armando PDF..." : "📤 Compartir PDF"}
      </button>
      <button className="btn-secondary" onClick={descargar} disabled={!!ocupado}>
        {ocupado === "descargar" ? "Armando PDF..." : "⬇ Descargar PDF"}
      </button>
      {error && <span className="self-center text-sm text-red-600">{error}</span>}
    </>
  );
}
