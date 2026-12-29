import type { Enlace } from "@/lib/enlaces";

/**
 * Formularios y páginas de afuera, en el inicio. Se cargan en Configuración. En la computadora es un recuadro como los demás
 * accesos; en el celular, una fila discreta de botones, para que resalten Informes y Parte semanal.
 */
export function EnlacesRapidos({ enlaces }: { enlaces: Enlace[] }) {
  return (
    <nav
      aria-labelledby="enlaces-rapidos"
      className="flex flex-col gap-2 max-sm:col-span-full sm:min-h-40 sm:justify-between sm:gap-4 sm:rounded-2xl sm:bg-linear-to-br sm:from-[#7a4bc0] sm:to-[#4b2a82] sm:p-4 sm:text-white sm:shadow-lg"
    >
      <div className="flex items-center gap-1.5 text-slate-500 sm:gap-2 sm:text-white">
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 sm:-ml-1 sm:h-10 sm:w-10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M10 13.5a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.6 1.6M14 10.5a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.6-1.6" />
        </svg>
        <h3 id="enlaces-rapidos" className="leading-tight max-sm:font-sans max-sm:text-sm max-sm:font-normal sm:font-marca sm:text-lg sm:font-bold">Enlaces rápidos</h3>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-1">
        {enlaces.map((e) => (
          <a
            key={e.href}
            href={e.href}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 break-words rounded-xl text-sm font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-white max-sm:flex max-sm:min-h-12 max-sm:items-center max-sm:justify-center max-sm:border max-sm:border-[#7a4bc0] max-sm:bg-panel max-sm:p-1.5 max-sm:text-center max-sm:leading-tight sm:bg-white/15 sm:px-3 sm:py-2 sm:leading-snug sm:hover:bg-white/30"
          >
            {e.nombre}
          </a>
        ))}
      </div>
    </nav>
  );
}
