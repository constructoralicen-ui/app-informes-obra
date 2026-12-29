import type { Enlace } from "@/lib/enlaces";

/** Recuadro del inicio con los formularios y páginas de afuera, del mismo estilo que los accesos. Se cargan en Configuración. */
export function EnlacesRapidos({ enlaces }: { enlaces: Enlace[] }) {
  return (
    <nav aria-labelledby="enlaces-rapidos" className="flex min-h-40 flex-col justify-between gap-4 rounded-2xl bg-linear-to-br from-[#7a4bc0] to-[#4b2a82] p-4 text-white shadow-lg max-sm:col-span-full">
      <div className="flex items-center gap-2">
        <svg viewBox="0 0 24 24" className="-ml-1 h-10 w-10 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M10 13.5a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.6 1.6M14 10.5a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.6-1.6" />
        </svg>
        <h3 id="enlaces-rapidos" className="font-marca text-lg font-bold leading-tight">Enlaces rápidos</h3>
      </div>
      <div className="grid gap-2">
        {enlaces.map((e) => (
          <a
            key={e.href}
            href={e.href}
            target="_blank"
            rel="noreferrer"
            className="break-words rounded-xl bg-white/15 px-3 py-2 text-sm font-semibold leading-snug outline-none transition hover:bg-white/30 focus-visible:ring-2 focus-visible:ring-white"
          >
            {e.nombre}
          </a>
        ))}
      </div>
    </nav>
  );
}
