import { Suspense } from "react";
import Link from "next/link";
import { SeguirDonde } from "@/components/SeguirDonde";
import { puedeBackPresupuestos, requerirSesion, requerirUsuario } from "@/lib/auth";
import { cargarEnlaces } from "@/lib/enlaces";
import { puedeVerEnlace, puedeVerObras } from "@/lib/permisos";
import { AnchoCompleto } from "@/components/AnchoCompleto";
import { EnlacesRapidos } from "@/components/EnlacesRapidos";
import { IlustracionObra } from "@/components/IlustracionObra";
import { PorAprobar } from "@/components/PorAprobar";

interface Acceso {
  href: string;
  nombre: string;
  detalle: string;
  /** Trazos del ícono, en un cuadro de 24 x 24. */
  icono: string;
  fondo: string;
}

const AZUL = "from-navy to-navy-oscuro";
// Mismos colores que en el resto de la app: informe coral, parte celeste, presupuestos azul
const GRUPOS: { titulo: string; href?: string; enlaces?: boolean; accesos: Acceso[] }[] = [
  {
    titulo: "Obras",
    href: "/obras",
    accesos: [
      {
        href: "/informes/nuevo?tipo=visita",
        nombre: "Nuevo informe",
        detalle: "Cargar un informe de visita",
        icono: "M9 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3M9 3h6v4H9zM8.5 12l1.5 1.5 2.5-3M14.5 12H16M8.5 17H16",
        fondo: "from-[#d9412b] to-[#a62d1c]",
      },
      {
        href: "/informes/nuevo?tipo=semanal",
        nombre: "Nuevo parte semanal",
        detalle: "Cargar los trabajos de la semana",
        icono: "M4 6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17.5h2",
        fondo: "from-[#0f8295] to-[#0b5866]",
      },
      {
        href: "/comparativas",
        nombre: "Comparativas",
        detalle: "Comparar proveedores y elegir ganador",
        icono: "M12 4v16M8 20h8M5 7h14M5 7l-2.5 6h5zM19 7l-2.5 6h5zM2.5 13a2.5 2.5 0 0 0 5 0M16.5 13a2.5 2.5 0 0 0 5 0",
        fondo: AZUL,
      },
    ],
  },
  {
    titulo: "Oficina técnica",
    enlaces: true,
    accesos: [
      {
        href: "/presupuestos",
        nombre: "Presupuesto",
        detalle: "Armar o ver presupuestos",
        icono: "M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM8.5 6.5h7v3h-7zM8.5 13.5h.01M12 13.5h.01M15.5 13.5h.01M8.5 17h.01M12 17h.01M15.5 17h.01",
        fondo: AZUL,
      },
      {
        href: "/presupuestos/precios",
        nombre: "Consulta de precios",
        detalle: "Ver precios de mano de obra y materiales",
        icono: "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.3 15.3 20.5 20.5M12.4 8.3c-.4-.5-1-.8-1.9-.8-1.1 0-1.9.5-1.9 1.4 0 2.1 3.9 1.1 3.9 3.2 0 .9-.8 1.4-2 1.4-.9 0-1.6-.3-2-.9M10.5 6.5v1M10.5 13.5v1",
        fondo: AZUL,
      },
    ],
  },
  {
    titulo: "Administración",
    accesos: [
      {
        href: "/honorarios",
        nombre: "Honorarios",
        detalle: "Calcular el mes y repartirlo por obra",
        icono: "M3 6h18v12H3zM12 9.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6M6 9.5v5M18 9.5v5",
        fondo: AZUL,
      },
    ],
  },
];

/** Para quien puede ver informes o partes pero no cargarlos. */
const VER_OBRAS: Acceso = {
  href: "/obras",
  nombre: "Ver obras",
  detalle: "Informes y partes de cada obra",
  icono: "M4 21V8l8-4 8 4v13M2.5 21h19M9 21v-5h6v5M8.5 11h.01M12 11h.01M15.5 11h.01",
  fondo: "from-[#0f8295] to-[#0b5866]",
};

/** Página de inicio: accesos casi sin consultas (solo los enlaces rápidos), para que abra enseguida. Lo pendiente de aprobar aparece cuando llega. */
export default async function Inicio() {
  const [{ perfil }, enlaces] = await Promise.all([requerirUsuario(), requerirSesion().then(({ supabase }) => cargarEnlaces(supabase))]);
  const grupos = GRUPOS.map((g) => {
    const accesos = g.accesos.filter((a) => puedeVerEnlace(perfil, a.href));
    const veObras = g.href === "/obras" && puedeVerObras(perfil);
    if (veObras && !accesos.some((a) => a.href.startsWith("/informes/nuevo"))) accesos.unshift(VER_OBRAS);
    // Los formularios los usan todos, también quien no tiene acceso a los presupuestos
    return { ...g, href: veObras ? g.href : undefined, accesos, enlaces: g.enlaces ? enlaces : [] };
  }).filter((g) => g.accesos.length || g.enlaces.length);
  const tieneAccesos = grupos.some((g) => g.accesos.length);
  const hoy = new Date().toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Argentina/Buenos_Aires" });

  return (
    <AnchoCompleto className="space-y-8">
      <section className="relative flex min-h-64 flex-col overflow-hidden rounded-3xl bg-linear-to-b from-navy-oscuro to-navy p-6 sm:min-h-64 sm:justify-center sm:p-10">
        <IlustracionObra className="absolute bottom-0 right-0 h-36 w-auto max-w-none sm:h-[92%]" />
        <div className="relative sm:max-w-[45%]">
          <p className="text-sm text-white/75 first-letter:uppercase">{hoy}</p>
          <h1 className="mt-1 break-words text-3xl font-bold leading-tight text-white sm:text-4xl">Hola, {perfil.nombre ?? perfil.email}</h1>
          <p className="mt-2 text-white/85">{tieneAccesos ? "¿Qué querés hacer?" : "Todavía no tenés sectores habilitados. Pedile al administrador que te dé acceso."}</p>
        </div>
      </section>

      <SeguirDonde />

      {puedeBackPresupuestos(perfil) && <Suspense><PorAprobar /></Suspense>}

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-6">
        {grupos.map((g) => (
          <section key={g.titulo} className={`grid grid-cols-2 grid-rows-[auto_1fr] gap-3 ${g.accesos.length + (g.enlaces.length ? 1 : 0) > 2 ? "sm:grid-cols-3" : ""}`}>
            <h2 className="col-span-full text-xl font-bold">
              {g.href ? (
                <Link href={g.href} className="group/titulo inline-flex items-center gap-2 hover:text-coral">
                  {g.titulo}
                  <span className="text-sm font-normal text-slate-500 group-hover/titulo:text-coral">Ver todas →</span>
                </Link>
              ) : g.titulo}
            </h2>
            {/* En el celular van de a dos: si el último queda solo (es par porque el título cuenta como primero), ocupa todo el ancho */}
            {g.accesos.map((a) => (
              <Link
                key={a.href}
                href={a.href}
                className={`flex min-h-40 flex-col justify-between gap-6 rounded-2xl bg-linear-to-br p-4 text-white shadow-lg outline-none transition hover:-translate-y-0.5 hover:brightness-115 focus-visible:ring-2 focus-visible:ring-white motion-reduce:transform-none max-sm:last:even:col-span-full ${a.fondo}`}
              >
                <svg viewBox="0 0 24 24" className="-ml-1 h-10 w-10 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d={a.icono} />
                </svg>
                <span>
                  <span className="block font-marca text-lg font-bold leading-tight">{a.nombre}</span>
                  <span className="mt-1 block text-sm leading-snug text-white/85">{a.detalle}</span>
                </span>
              </Link>
            ))}
            {g.enlaces.length > 0 && <EnlacesRapidos enlaces={g.enlaces} />}
          </section>
        ))}
      </div>
    </AnchoCompleto>
  );
}
