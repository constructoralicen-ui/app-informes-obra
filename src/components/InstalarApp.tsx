"use client";

import { useEffect, useState } from "react";

type EventoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Aviso para instalar la app en la pantalla de inicio del celular. */
export function InstalarApp() {
  const [evento, setEvento] = useState<EventoInstalar | null>(null);
  const [esIphone, setEsIphone] = useState(false);
  const [oculto, setOculto] = useState(true);

  useEffect(() => {
    const instalada =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (instalada || localStorage.getItem("ocultar-instalar") === "1") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEsIphone(/iphone|ipad|ipod/i.test(navigator.userAgent));
    setOculto(false);
    const alPreguntar = (e: Event) => {
      e.preventDefault();
      setEvento(e as EventoInstalar);
    };
    window.addEventListener("beforeinstallprompt", alPreguntar);
    return () => window.removeEventListener("beforeinstallprompt", alPreguntar);
  }, []);

  if (oculto || (!evento && !esIphone)) return null;

  function cerrar() {
    localStorage.setItem("ocultar-instalar", "1");
    setOculto(true);
  }

  return (
    <div className="card flex items-start gap-3 border-orange-200 bg-orange-50">
      <span className="text-2xl">📲</span>
      <div className="flex-1 space-y-2 text-sm">
        <p className="font-semibold">Instalá la app en tu celular</p>
        {evento ? (
          <button
            className="btn-primary"
            onClick={async () => {
              await evento.prompt();
              await evento.userChoice;
              setEvento(null);
            }}
          >
            Instalar
          </button>
        ) : (
          <p className="text-slate-700">
            En Safari tocá el botón <b>Compartir</b> (el cuadrado con la flecha ⬆️) y después{" "}
            <b>&quot;Agregar a pantalla de inicio&quot;</b>.
          </p>
        )}
      </div>
      <button className="text-slate-400" onClick={cerrar} aria-label="Cerrar">✕</button>
    </div>
  );
}
