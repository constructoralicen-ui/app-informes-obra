import { Suspense } from "react";
import { AnchoCompleto } from "@/components/AnchoCompleto";
import { abrir } from "./_lib/datos";
import { Pestanas } from "./_componentes/Pestanas";

/** Sector de honorarios, solo para administradores. */
export default async function HonorariosLayout({ children }: LayoutProps<"/honorarios">) {
  const listo = !!(await abrir());
  return (
    <AnchoCompleto>
      <div className="space-y-5">
        <h1 className="text-2xl font-bold">Honorarios</h1>
        {listo ? (
          <>
            <Suspense><Pestanas /></Suspense>
            {children}
          </>
        ) : (
          <p className="card">
            Falta instalar la base de este sector: ejecutá <code>supabase/migraciones/036_honorarios.sql</code> en Supabase &gt; SQL Editor y volvé a cargar la página.
          </p>
        )}
      </div>
    </AnchoCompleto>
  );
}
