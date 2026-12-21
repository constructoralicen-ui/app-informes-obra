import Link from "next/link";
import { requerirUsuario } from "@/lib/auth";

interface Acceso {
  href: string;
  icono: string;
  nombre: string;
  detalle: string;
}

const GRUPOS: { titulo: string; borde: string; accesos: Acceso[] }[] = [
  {
    titulo: "Obra",
    borde: "hover:border-coral focus-visible:border-coral",
    accesos: [
      { href: "/obras?tipo=visita", icono: "📋", nombre: "Informes", detalle: "Cargar o ver informes de visita" },
      { href: "/obras?tipo=semanal", icono: "📅", nombre: "Parte semanal", detalle: "Cargar o ver partes semanales" },
    ],
  },
  {
    titulo: "Costos",
    borde: "hover:border-celeste focus-visible:border-celeste",
    accesos: [
      { href: "/presupuestos", icono: "🧾", nombre: "Presupuesto", detalle: "Armar o ver presupuestos" },
      { href: "/presupuestos/precios?ver=mdo", icono: "👷", nombre: "Costo MDO", detalle: "Consultar precios de mano de obra" },
      { href: "/presupuestos/precios?ver=materiales", icono: "🧱", nombre: "Costo materiales", detalle: "Consultar precios de materiales" },
    ],
  },
];

/** Página de inicio: solo accesos, sin consultas, para que abra enseguida. */
export default async function Inicio() {
  const { perfil } = await requerirUsuario();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Hola, {perfil.nombre ?? perfil.email}</h1>
        <p className="text-slate-500">¿Qué querés hacer?</p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        {GRUPOS.map((g) => (
          <section key={g.titulo} className="space-y-3">
            <h2 className="text-lg font-semibold">{g.titulo}</h2>
            {g.accesos.map((a) => (
              <Link key={a.href} href={a.href} className={`card flex items-center gap-4 py-4 outline-none transition ${g.borde}`}>
                <span className="text-3xl" aria-hidden>{a.icono}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold">{a.nombre}</span>
                  <span className="block text-sm text-slate-500">{a.detalle}</span>
                </span>
                <span className="text-slate-400" aria-hidden>›</span>
              </Link>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
