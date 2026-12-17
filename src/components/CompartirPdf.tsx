"use client";

import { useState } from "react";

/** Descarga el PDF y, en el celular, permite compartirlo (WhatsApp, mail, etc.). */
export function CompartirPdf({ informeId }: { informeId: string }) {
  const [ocupado, setOcupado] = useState<"compartir" | "descargar" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function obtener() {
    const res = await fetch(`/api/informes/${informeId}/pdf`);
    if (!res.ok) throw new Error("No se pudo generar el PDF");
    const nombre = res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "informe.pdf";
    return new File([await res.blob()], nombre, { type: "application/pdf" });
  }

  async function compartir() {
    setError(null);
    setOcupado("compartir");
    try {
      const archivo = await obtener();
      if (navigator.canShare?.({ files: [archivo] })) {
        await navigator.share({ files: [archivo], title: archivo.name });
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
