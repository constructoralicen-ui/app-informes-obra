"use client";

import { useEffect, useState } from "react";

type EventoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Botón chico para instalar la app en el celular (va arriba a la derecha). */
export function InstalarApp() {
  const [evento, setEvento] = useState<EventoInstalar | null>(null);
  const [esIphone, setEsIphone] = useState(false);
  const [instalada, setInstalada] = useState(true);
  const [ayuda, setAyuda] = useState(false);

  useEffect(() => {
    const ya =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (ya) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEsIphone(/iphone|ipad|ipod/i.test(navigator.userAgent));
    setInstalada(false);
    const alPreguntar = (e: Event) => {
      e.preventDefault();
      setEvento(e as EventoInstalar);
    };
    window.addEventListener("beforeinstallprompt", alPreguntar);
    return () => window.removeEventListener("beforeinstallprompt", alPreguntar);
  }, []);

  if (instalada || (!evento && !esIphone)) return null;

  return (
    <div className="relative">
      <button
        className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        onClick={async () => {
          if (evento) {
            await evento.prompt();
            await evento.userChoice;
            setEvento(null);
          } else setAyuda((a) => !a);
        }}
        title="Instalar la app en este celular"
      >
        📲 Instalar app
      </button>
      {ayuda && (
        <div className="absolute right-0 top-9 z-30 w-64 rounded-xl border border-slate-300 bg-panel p-3 text-xs text-slate-700 shadow-xl">
          En Safari tocá <b>Compartir</b> (el cuadrado con la flecha ⬆️) y después <b>&quot;Agregar a pantalla de inicio&quot;</b>.
          <button className="mt-2 block text-slate-500 underline" onClick={() => setAyuda(false)}>Cerrar</button>
        </div>
      )}
    </div>
  );
}
