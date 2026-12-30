"use client";

import { useState } from "react";
import Link from "next/link";

/** Menú tipo hamburguesa para el celular y la tablet, con todas las opciones. */
export function MenuMovil({ esAdmin, obras, presupuestos, configuracion, nombre }: {
  esAdmin: boolean;
  obras: boolean;
  presupuestos: boolean;
  configuracion: boolean;
  nombre: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const cerrar = () => setAbierto(false);
  const item = "block rounded-lg px-3 py-3 text-base text-slate-800 hover:bg-slate-100";
  return (
    <div className="lg:hidden">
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
            {esAdmin && <Link href="/honorarios" className={item} onClick={cerrar}>💵 Honorarios</Link>}
            {esAdmin && <Link href="/documentos" className={item} onClick={cerrar}>📁 Documentos</Link>}
            {configuracion && <Link href="/configuracion" className={item} onClick={cerrar}>⚙️ Configuración</Link>}
            <p className="border-t border-slate-200 px-3 pb-1 pt-3 text-sm text-slate-500">👤 {nombre}</p>
            <Link href="/seguridad" className={item} onClick={cerrar}>🔒 Ingreso con huella o PIN</Link>
            <form action="/logout" method="post">
              <button className={`${item} w-full text-left text-red-600`}>↩ Salir</button>
            </form>
          </nav>
        </>
      )}
    </div>
  );
}
