import { Suspense } from "react";
import { requerirAdmin } from "@/lib/auth";
import { AnchoCompleto } from "@/components/AnchoCompleto";
import { instalado } from "./_lib/datos";
import { Pestanas } from "./_componentes/Pestanas";

/** Honorarios: apartado de prueba, solo para administradores. Todo lo suyo está en esta carpeta y en la migración 036. */
export default async function HonorariosLayout({ children }: LayoutProps<"/honorarios">) {
  const { supabase } = await requerirAdmin();
  const listo = await instalado(supabase);
  return (
    <AnchoCompleto>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Honorarios</h1>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">En prueba · solo administradores</span>
        </div>
        {listo ? (
          <>
            <Suspense><Pestanas /></Suspense>
            {children}
          </>
        ) : (
          <p className="card">
            Falta instalar la base de este apartado: ejecutá <code>supabase/migraciones/036_honorarios.sql</code> en Supabase &gt; SQL Editor y volvé a cargar la página.
          </p>
        )}
      </div>
    </AnchoCompleto>
  );
}
