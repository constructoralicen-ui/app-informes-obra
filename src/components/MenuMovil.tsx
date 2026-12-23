"use client";

import { useState } from "react";
import Link from "next/link";

/** Menú tipo hamburguesa para el celular, con todas las opciones. */
export function MenuMovil({ esAdmin, obras, presupuestos, backPresupuestos }: { esAdmin: boolean; obras: boolean; presupuestos: boolean; backPresupuestos: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const cerrar = () => setAbierto(false);
  const item = "block rounded-lg px-3 py-3 text-base text-slate-800 hover:bg-slate-100";
  return (
    <div className="sm:hidden">
      <button
        className="grid h-10 w-10 place-items-center rounded-lg text-slate-800 hover:bg-slate-100"
        onClick={() => setAbierto((a) => !a)}
        aria-label={abierto ? "Cerrar menú" : "Abrir menú"}
        aria-expanded={abierto}
      >
        {abierto ? (
          <span className="text-2xl leading-none">✕</span>
        ) : (
          <span className="flex flex-col gap-1.5">
            <span className="block h-0.5 w-6 rounded bg-current" />
            <span className="block h-0.5 w-6 rounded bg-current" />
            <span className="block h-0.5 w-6 rounded bg-current" />
          </span>
        )}
      </button>
      {abierto && (
        <>
          <div className="fixed inset-0 top-14 z-20 bg-black/50" onClick={cerrar} />
          <nav className="fixed inset-x-0 top-14 z-30 space-y-1 border-b border-slate-200 bg-panel p-3 shadow-2xl">
            <Link href="/" className={item} onClick={cerrar}>🏠 Inicio</Link>
            {obras && <Link href="/obras" className={item} onClick={cerrar}>🏗️ Obras</Link>}
            {presupuestos && <Link href="/presupuestos" className={item} onClick={cerrar}>🧾 Presupuestos</Link>}
            {presupuestos && <Link href="/comparativas" className={item} onClick={cerrar}>⚖️ Comparativas</Link>}
            <Link href="/seguridad" className={item} onClick={cerrar}>🔒 Ingreso con huella o PIN</Link>
            {esAdmin && <Link href="/admin" className={item} onClick={cerrar}>🛠️ Administración</Link>}
            {esAdmin && <Link href="/drive" className={item} onClick={cerrar}>📁 Google Drive</Link>}
            {backPresupuestos && <Link href="/presupuestos/admin" className={item} onClick={cerrar}>🧮 Back de presupuestos</Link>}
            {backPresupuestos && <Link href="/importar" className={item} onClick={cerrar}>📥 Importar archivos</Link>}
            <form action="/logout" method="post">
              <button className={`${item} w-full text-left text-red-600`}>↩ Salir</button>
            </form>
          </nav>
        </>
      )}
    </div>
  );
}
