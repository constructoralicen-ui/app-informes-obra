"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CLAVE_PANTALLA, CLAVE_VISTA, MINUTOS_AFUERA } from "@/lib/entrada";

/**
 * En el celular o la app instalada, volver después de un rato lleva al inicio (con "atrás" se vuelve a donde se estaba).
 * Si quedó algo escrito sin guardar, no se mueve. También anota lo que usa `AL_ABRIR` para reconocer cuándo se entra.
 */
export function VolverAlInicio() {
  const router = useRouter();
  const ruta = usePathname();

  useEffect(() => {
    /** Pantalla en la que se escribió algo por última vez. */
    let escrita = "";
    let salida = 0;
    const anotar = () => {
      try {
        sessionStorage.setItem(CLAVE_VISTA, String(Date.now()));
        localStorage.setItem(CLAVE_PANTALLA, location.pathname + location.search);
      } catch {}
    };
    const alEscribir = (e: Event) => {
      // Los editores con guardado automático avisan solos cuando queda algo pendiente
      if (!(e.target instanceof Element && e.target.closest("[data-guardado-automatico]"))) escrita = location.href;
    };
    const alCambiar = () => {
      if (document.visibilityState === "hidden") {
        salida = Date.now();
        return anotar();
      }
      const afuera = salida ? Date.now() - salida : 0;
      salida = 0;
      const celular = matchMedia("(display-mode: standalone)").matches || matchMedia("(pointer: coarse)").matches;
      if (celular && afuera >= MINUTOS_AFUERA * 60000 && !["/", "/login"].includes(location.pathname)) {
        // La misma pregunta que hace el navegador antes de cerrar: quien tiene algo sin guardar, la frena
        const seguir = window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
        if (seguir && escrita !== location.href) router.push("/");
      }
      anotar();
    };
    document.addEventListener("input", alEscribir);
    document.addEventListener("visibilitychange", alCambiar);
    // El navegador puede cerrarse sin avisar: mientras se usa, se anota cada tanto
    const reloj = setInterval(() => document.visibilityState === "visible" && anotar(), 60000);
    return () => {
      document.removeEventListener("input", alEscribir);
      document.removeEventListener("visibilitychange", alCambiar);
      clearInterval(reloj);
    };
  }, [router]);

  useEffect(() => {
    try {
      sessionStorage.setItem(CLAVE_VISTA, String(Date.now()));
      localStorage.setItem(CLAVE_PANTALLA, location.pathname + location.search);
    } catch {}
  }, [ruta]);

  return null;
}
