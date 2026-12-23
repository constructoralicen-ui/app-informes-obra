"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { compararPendientes, descartarAlta, subirProveedor, type Resultado } from "@/app/comparativas/altas";
import { Aviso } from "@/components/admin/Aviso";
import { CamposFicha, valoresDe } from "@/components/CamposFicha";
import { Ventana } from "@/components/presupuestos/Ventana";
import type { CampoFicha } from "@/lib/fichas";

export interface Alta { id: string; nombre: string; parecido: string | null; comparado: boolean; detalle: string; encargado: string | null; comparativaId: string | null }

export function Altas({ tipo, titulo, altas, campos, sinDirectorio = false, children }: {
  tipo: "contratista" | "proveedor";
  titulo: string;
  altas: Alta[];
  campos: CampoFicha[];
  sinDirectorio?: boolean;
  children: React.ReactNode;
}) {
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [cargando, setCargando] = useState<Alta | null>(null);
  const [ocupado, iniciar] = useTransition();
  const hacer = (f: () => Promise<Resultado>, alSalirBien?: () => void) =>
    iniciar(async () => {
      const r = await f().catch(() => ({ ok: false, mensaje: "No hubo respuesta. Probá de nuevo." }));
      setResultado(r);
      if (r.ok) alSalirBien?.();
    });
  const copiar = async (a: Alta) => {
    try {
      await navigator.clipboard.writeText(a.nombre);
      setCopiado(a.id);
    } catch {
      setResultado({ ok: false, mensaje: "El navegador no dejó copiar. Seleccioná el nombre y copialo a mano." });
    }
  };

  if (!altas.length && !resultado) return null;
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">{titulo} ({altas.length})</h2>
        {altas.length > 0 && !sinDirectorio && (
          <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={ocupado} onClick={() => hacer(() => compararPendientes(tipo))}>
            {ocupado ? "Comparando…" : "Comprobar en ClickUp"}
          </button>
        )}
      </div>
      {altas.length > 0 && <p className="text-sm text-slate-600">{children}</p>}
      {resultado && !cargando && <Aviso {...resultado} />}
      {altas.length > 0 && (
        <div className="card divide-y divide-slate-200 p-0">
          {altas.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm">
              <div className="min-w-0 flex-1 basis-60">
                <p className="break-words font-semibold">{a.nombre}</p>
                <p className="text-xs text-slate-500">{a.comparativaId ? <Link href={`/comparativas/${a.comparativaId}`} className="hover:underline">{a.detalle}</Link> : a.detalle}</p>
                <p className="text-xs text-slate-500">Comparativa hecha por: <span className="font-semibold text-slate-700">{a.encargado ?? "sin dato"}</span></p>
                {a.parecido && <p className="text-xs text-amber-700">En ClickUp hay uno parecido: {a.parecido}</p>}
                {!a.comparado && <p className="text-xs text-amber-700">Todavía no se comparó con ClickUp: puede que ya esté.</p>}
              </div>
              {tipo === "contratista" ? (
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => copiar(a)}>{copiado === a.id ? "✓ Copiado" : "Copiar nombre"}</button>
              ) : (
                <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={ocupado || sinDirectorio} onClick={() => { setResultado(null); setCargando(a); }}>Cargar datos y subir</button>
              )}
              <button type="button" className="btn-secondary px-3 py-1.5 text-xs text-red-600" disabled={ocupado} title="No hace falta agregarlo: no se vuelve a proponer" onClick={() => hacer(() => descartarAlta(a.id))}>Descartar</button>
            </div>
          ))}
        </div>
      )}

      {cargando && (
        <Ventana titulo="Proveedor nuevo" onCerrar={() => setCargando(null)}>
          <form
            className="space-y-3"
            action={(f) => hacer(() => subirProveedor(cargando.id, String(f.get("nombre")), valoresDe(campos, f)), () => setCargando(null))}
            // Sin esto React vacía el formulario al terminar, también si ClickUp rechazó algún dato
            onReset={(e) => e.preventDefault()}
          >
            <div>
              <label className="label" htmlFor="alta-nombre">Nombre</label>
              <input id="alta-nombre" name="nombre" defaultValue={cargando.nombre} required className="input" />
            </div>
            <CamposFicha campos={campos} />
            {resultado && !resultado.ok && <Aviso {...resultado} />}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setCargando(null)}>Cancelar</button>
              <button className="btn-primary" disabled={ocupado}>{ocupado ? "Subiendo…" : "Subir a ClickUp"}</button>
            </div>
          </form>
        </Ventana>
      )}
    </section>
  );
}
