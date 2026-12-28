/** Cuánto tiempo sin usar la app hace que volver cuente como entrar de nuevo. */
export const MINUTOS_AFUERA = 10;

/** Última vez que se vio la app en esta pestaña (sessionStorage) y última pantalla vista (localStorage). */
export const CLAVE_VISTA = "licen-vista";
export const CLAVE_PANTALLA = "licen-pantalla";

/** Aviso que manda el navegador cuando la app se puede instalar, guardado para el botón "Instalar app". */
export const AVISO_INSTALAR = "licen-instalar";

/**
 * Se ejecuta en el navegador antes de mostrar la página:
 * - Si se está entrando a la app por la última pantalla usada (el navegador reabrió la pestaña, o la completó en la
 *   barra de direcciones), lleva al inicio. Un enlace a otra pantalla, recargar o volver de Google no se tocan.
 * - Guarda el aviso de instalación, que puede llegar antes de que el botón esté listo.
 */
export const AL_ABRIR = `(function () {
  addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    window.avisoInstalar = e;
    dispatchEvent(new Event("${AVISO_INSTALAR}"));
  });
  try {
    if (location.pathname === "/" || location.pathname === "/login") return;
    var reciente = Date.now() - Number(sessionStorage.getItem("${CLAVE_VISTA}") || 0) < ${MINUTOS_AFUERA * 60000};
    if (reciente) return;
    var instalada = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    // El navegador durmió la pestaña para ahorrar memoria: en la computadora se sigue donde se estaba
    if (document.wasDiscarded && !instalada && !matchMedia("(pointer: coarse)").matches) return;
    var nav = performance.getEntriesByType("navigation")[0];
    var reabierta = !!nav && nav.type !== "navigate";
    // La app instalada ya abre en el inicio: si abre en otra pantalla es por un acceso directo o un enlace
    var misma = !instalada && !document.referrer && localStorage.getItem("${CLAVE_PANTALLA}") === location.pathname + location.search;
    if (reabierta || misma) {
      sessionStorage.setItem("${CLAVE_VISTA}", String(Date.now()));
      location.replace("/");
    }
  } catch (e) {}
})();`;
