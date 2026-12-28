"use client";

import { useEffect, useRef, useState } from "react";
import { AVISO_INSTALAR } from "@/lib/entrada";

type EventoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Ventana = Window & { avisoInstalar?: EventoInstalar | null };
type Equipo = "iphone" | "android" | "computadora";

const COMO: Record<"iphone" | "android", React.ReactNode> = {
  iphone: <>En Safari tocá <b>Compartir</b> (el cuadrado con la flecha ⬆️) y después <b>&quot;Agregar a pantalla de inicio&quot;</b>.</>,
  android: <>En Chrome tocá el menú <b>⋮</b> (arriba a la derecha) y después <b>&quot;Agregar a pantalla principal&quot;</b> o <b>&quot;Instalar app&quot;</b>.</>,
};

function equipo(): Equipo {
  const ua = navigator.userAgent;
  // El iPad se presenta como una Mac, pero con pantalla táctil
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return "iphone";
  return /android/i.test(ua) ? "android" : "computadora";
}

/**
 * Botón para instalar la app, siempre a la vista en el menú superior. Si el navegador puede instalarla, lo hace; si no,
 * explica cómo. Solo falta cuando ya se está usando la app instalada.
 */
export function InstalarApp() {
  const [en, setEn] = useState<Equipo | null>(null);
  const [evento, setEvento] = useState<EventoInstalar | null>(null);
  const [ayuda, setAyuda] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true) return;
    // Recién en el navegador se sabe qué equipo es
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEn(equipo());
    const tomar = () => setEvento((window as Ventana).avisoInstalar ?? null);
    tomar();
    window.addEventListener(AVISO_INSTALAR, tomar);
    return () => window.removeEventListener(AVISO_INSTALAR, tomar);
  }, []);

  useEffect(() => {
    if (!ayuda) return;
    const fuera = (e: MouseEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAyuda(false);
    };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [ayuda]);

  if (!en) return null;

  const instalar = async () => {
    if (!evento) return;
    setAyuda(false);
    await evento.prompt();
    await evento.userChoice;
    // El navegador deja usar cada aviso una sola vez
    (window as Ventana).avisoInstalar = null;
    setEvento(null);
  };

  return (
    <div ref={caja} className="relative">
      <button
        type="button"
        className="whitespace-nowrap rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        // En la computadora se muestra también cómo instalarla en el celular
        onClick={() => (evento && en !== "computadora" ? instalar() : setAyuda((a) => !a))}
        aria-expanded={ayuda}
      >
        📲 Instalar app
      </button>
      {ayuda && (
        <div className="absolute right-0 top-9 z-40 w-72 space-y-2 rounded-xl border border-slate-300 bg-panel p-4 text-sm text-slate-700 shadow-2xl">
          {en === "computadora" ? (
            <>
              <p>Para tenerla en el celular, abrí <b>{location.host}</b> desde el celular y:</p>
              <p><b className="text-slate-900">iPhone.</b> {COMO.iphone}</p>
              <p><b className="text-slate-900">Android.</b> {COMO.android}</p>
              {evento && <button type="button" className="btn-secondary w-full px-3 py-2" onClick={instalar}>Instalar en esta computadora</button>}
            </>
          ) : (
            <>
              <p>{COMO[en]}</p>
              <p className="text-xs text-slate-500">Si ya la instalaste, abrila desde el ícono de Licen.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
