"use client";

import { useState, useTransition } from "react";
import { elegirCarpeta, nuevaCarpeta, verCarpetas } from "@/app/configuracion/google-drive/acciones";
import type { Resultado } from "@/app/acciones";
import { Aviso } from "@/components/admin/Aviso";
import { Ventana } from "@/components/presupuestos/Ventana";
import { NOMBRE_TIPO, seGuardaSolo, type CarpetaDrive, type TipoDocumento } from "@/lib/drive/tipos";

const RAIZ: CarpetaDrive = { id: "root", nombre: "Mi unidad" };

/** Carpeta de Drive de un tipo de documento, con la ventana para recorrer el Drive y elegirla. */
export function ElegirCarpeta({ tipo, actual, puede }: { tipo: TipoDocumento; actual: CarpetaDrive | null; puede: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [camino, setCamino] = useState<CarpetaDrive[]>([RAIZ]);
  const [carpetas, setCarpetas] = useState<CarpetaDrive[] | null>(null);
  const [nombre, setNombre] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [ocupado, iniciar] = useTransition();
  // Un corte de conexión se avisa en la ventana, sin tirar la pantalla
  const avisar = (): { ok: false; mensaje: string } => ({ ok: false, mensaje: "No se pudo consultar Google Drive. Revisá la conexión y probá de nuevo." });
  const aca = camino[camino.length - 1];

  const ir = (nuevo: CarpetaDrive[]) => {
    setCamino(nuevo);
    setCarpetas(null);
    setError(null);
    iniciar(async () => {
      const r = await verCarpetas(nuevo[nuevo.length - 1].id).catch(avisar);
      if (r.ok) setCarpetas(r.carpetas);
      else setError(r.mensaje);
    });
  };

  const crear = () =>
    iniciar(async () => {
      setError(null);
      const r = await nuevaCarpeta(aca.id, nombre).catch(avisar);
      if (!r.ok) return setError(r.mensaje);
      setNombre("");
      ir([...camino, r.carpeta]);
    });

  const elegir = (id: string | null) =>
    iniciar(async () => {
      const r = await elegirCarpeta(tipo, id).catch(avisar);
      if (!r.ok && abierto) return setError(r.mensaje);
      setResultado(r);
      setAbierto(false);
    });

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 py-3 first:border-t-0">
      <span className="min-w-48 flex-1">
        <span className="block font-semibold">{NOMBRE_TIPO[tipo]}</span>
        <span className="text-sm text-slate-500">{actual ? `📁 ${actual.nombre} › Obra${tipo === "comparativa" ? " › Rubro" : ""}` : "Sin carpeta: no se guardan en Drive"}</span>
        {actual && <span className="block text-xs text-slate-500">{seGuardaSolo(tipo) ? "Se guardan solas al finalizarlas" : "Se guardan cuando tocás Guardar en Drive"}</span>}
      </span>
      {puede && (
        <button type="button" className="btn-secondary" onClick={() => { setAbierto(true); setResultado(null); ir([RAIZ]); }}>
          {actual ? "Cambiar carpeta" : "Elegir carpeta"}
        </button>
      )}
      {puede && actual && (
        <button type="button" className="btn-secondary" disabled={ocupado} onClick={() => elegir(null)}>Dejar de guardar</button>
      )}
      {resultado && <Aviso {...resultado} className="w-full" />}
      {abierto && (
        <Ventana titulo={`Carpeta para ${NOMBRE_TIPO[tipo].toLowerCase()}`} onCerrar={() => setAbierto(false)}>
          <nav className="flex flex-wrap items-center gap-1 text-sm">
            {camino.map((c, i) => (
              <span key={c.id} className="flex items-center gap-1">
                {i > 0 && <span className="text-slate-400">›</span>}
                <button type="button" disabled={ocupado || i === camino.length - 1} onClick={() => ir(camino.slice(0, i + 1))} className="enabled:text-celeste enabled:hover:underline disabled:font-semibold">
                  {c.nombre}
                </button>
              </span>
            ))}
          </nav>
          {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <div className="max-h-[40vh] overflow-y-auto rounded-xl border border-slate-200">
            {!carpetas && !error && <p className="p-3 text-sm text-slate-500">Cargando…</p>}
            {carpetas?.length === 0 && <p className="p-3 text-sm text-slate-500">No hay subcarpetas acá.</p>}
            {carpetas?.map((c) => (
              <button key={c.id} type="button" disabled={ocupado} onClick={() => ir([...camino, c])} className="block w-full border-b border-slate-200 px-3 py-2 text-left last:border-b-0 hover:bg-slate-100">
                📁 {c.nombre}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre de una carpeta nueva" aria-label="Nombre de una carpeta nueva" className="input min-w-40 flex-1" />
            <button type="button" className="btn-secondary" disabled={ocupado || !nombre.trim()} onClick={crear}>+ Crear acá</button>
          </div>
          <button type="button" className="btn-primary w-full" disabled={ocupado || aca.id === "root"} onClick={() => elegir(aca.id)}>
            {aca.id === "root" ? "Entrá a una carpeta para elegirla" : `Guardar en "${aca.nombre}"`}
          </button>
        </Ventana>
      )}
    </div>
  );
}
