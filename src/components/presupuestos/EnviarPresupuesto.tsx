"use client";

import { useEffect, useRef, useState } from "react";
import { enviarPresupuestoAClickUp, prepararEnvio, type DatosEnvio } from "@/app/presupuestos/acciones-clickup";
import type { ResultadoTanda } from "@/lib/presupuestos/clickup";
import { Ventana } from "./Ventana";

const GENERAL = "__general__";
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Botón para generar en ClickUp el listado de tareas del presupuesto. `listo`: ya está guardado y tiene tareas. */
export function EnviarPresupuesto({ id, listo }: { id: string; listo: boolean }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button type="button" className="btn-secondary" disabled={!listo} onClick={() => setAbierta(true)} title="Crear las tareas de este presupuesto en la lista de ClickUp de la obra">
        ✓ Tareas a ClickUp
      </button>
      {abierta && <VentanaEnvio id={id} onCerrar={() => setAbierta(false)} />}
    </>
  );
}

type Avance = Pick<ResultadoTanda, "hechas" | "total"> & { espera: boolean };

function VentanaEnvio({ id, onCerrar }: { id: string; onCerrar: () => void }) {
  const [datos, setDatos] = useState<DatosEnvio | { error: string } | null>(null);
  const [subobra, setSubobra] = useState("");
  const [deNuevo, setDeNuevo] = useState(false);
  const [avance, setAvance] = useState<Avance | null>(null);
  const [fin, setFin] = useState<ResultadoTanda | null>(null);
  const cerrada = useRef(false);

  useEffect(() => {
    cerrada.current = false;
    prepararEnvio(id)
      .catch(() => ({ error: "No hubo respuesta. Cerrá esta ventana y probá de nuevo." }))
      .then((d) => {
        if (cerrada.current) return;
        setDatos(d);
        if ("error" in d) return;
        if (!d.subobras.length || (d.enviado && !d.enviado.subobra)) setSubobra(GENERAL);
        else if (d.enviado?.subobra && d.subobras.includes(d.enviado.subobra)) setSubobra(d.enviado.subobra);
      });
    return () => { cerrada.current = true; };
  }, [id]);

  const enviar = async () => {
    setFin(null);
    setAvance({ hechas: 0, total: 0, espera: false });
    const suma = { creadas: 0, actualizadas: 0, avisos: new Set<string>() };
    let desdeCero = deNuevo;
    let r: ResultadoTanda;
    try {
      do {
        r = await enviarPresupuestoAClickUp(id, { subobra: subobra === GENERAL ? null : subobra, deNuevo: desdeCero });
        // Lo de empezar de nuevo va una sola vez: repetirlo borraría lo que ya se anotó
        if (r.estado !== "error") desdeCero = false;
        suma.creadas += r.creadas;
        suma.actualizadas += r.actualizadas;
        r.avisos.forEach((a) => suma.avisos.add(a));
        if (r.estado === "sigue") {
          setAvance((a) => ({ hechas: Math.max(r.hechas, a?.hechas ?? 0), total: r.total || (a?.total ?? 0), espera: !!r.espera }));
          if (r.espera) await new Promise((ok) => setTimeout(ok, r.espera! * 1000));
        }
      } while (r.estado === "sigue" && !cerrada.current);
    } catch {
      setDeNuevo(false); // pudo haber empezado: repetirlo desde cero duplicaría
      r = { estado: "error", mensaje: "Se cortó la conexión. Lo enviado quedó guardado: volvé a enviar para seguir.", hechas: 0, total: 0, creadas: 0, actualizadas: 0, avisos: [] };
    }
    if (cerrada.current) return;
    setAvance(null);
    if (r.estado !== "error" || r.creadas) setDeNuevo(false);
    setFin({ ...r, creadas: suma.creadas, actualizadas: suma.actualizadas, avisos: [...suma.avisos] });
  };

  const cerrar = () => {
    if (avance && !confirm("Todavía se están enviando tareas. Si cerrás, se corta; después podés volver a enviar y sigue donde quedó. ¿Cerrar?")) return;
    onCerrar();
  };

  return (
    <Ventana titulo="Generar las tareas en ClickUp" onCerrar={cerrar}>
      {!datos ? (
        <p className="text-sm text-slate-500">Leyendo el presupuesto…</p>
      ) : "error" in datos ? (
        <p className="text-sm text-red-600">{datos.error}</p>
      ) : (
        <div className="space-y-4 text-sm">
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="font-semibold">{datos.nombre}</p>
            <p className="ml-4 text-slate-600">└ {cuantos(datos.rubros, "rubro", "rubros")}</p>
            <p className="ml-8 text-slate-600">└ {cuantos(datos.ubicaciones, "ubicación", "ubicaciones")} dentro de los rubros</p>
            <p className="ml-12 text-slate-600">└ {cuantos(datos.tareas, "tarea", "tareas")} con unidad y cantidad</p>
          </div>
          <p className="text-slate-600">Van a la lista de ClickUp de <b>{datos.obra}</b>, sin precios.</p>
          {datos.sinUbicacion > 0 && <p className="text-amber-700">⚠ {cuantos(datos.sinUbicacion, "tarea no tiene", "tareas no tienen")} ubicación: van dentro de «Sin ubicación» en cada rubro.</p>}
          {datos.sinCantidad > 0 && <p className="text-amber-700">⚠ {cuantos(datos.sinCantidad, "tarea no tiene", "tareas no tienen")} cantidad.</p>}

          {datos.subobras.length > 0 && (
            <label className="block max-w-sm">
              <span className="label">SubObra</span>
              <select className="input" value={subobra} onChange={(e) => setSubobra(e.target.value)} disabled={!!avance}>
                <option value="">Elegir…</option>
                <option value={GENERAL}>General (sin SubObra)</option>
                {datos.subobras.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          )}

          {datos.enviado && !fin && (
            <div className="space-y-2 rounded-xl bg-sky-50 p-3 text-sky-800">
              <p>
                Este presupuesto ya se envió
                {datos.enviado.url && <> (<a href={datos.enviado.url} target="_blank" className="underline">ver en ClickUp</a>)</>}. Al enviarlo otra vez se agregan las tareas que faltan y se actualiza lo que cambió, sin repetir.
              </p>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={deNuevo} onChange={(e) => setDeNuevo(e.target.checked)} disabled={!!avance} />
                Crear todo de nuevo. Usalo si borraste las tareas en ClickUp o cambiaste la obra: las que estén allá no se borran.
              </label>
            </div>
          )}

          {avance && (
            <div role="status" className="space-y-1">
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div className="h-full bg-celeste transition-all" style={{ width: `${avance.total ? (100 * avance.hechas) / avance.total : 3}%` }} />
              </div>
              <p className="text-slate-600">
                {avance.total ? `${avance.hechas} de ${avance.total}` : "Enviando…"}
                {avance.espera && ". ClickUp limita cuántas tareas por minuto recibe: en un momento sigue solo."} No cierres esta ventana.
              </p>
            </div>
          )}

          {fin && (
            <div className={`space-y-1 rounded-xl p-3 ${fin.estado === "listo" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`} role="alert">
              <p className="font-semibold">
                {fin.estado !== "listo"
                  ? fin.mensaje
                  : fin.creadas || fin.actualizadas
                    ? `✓ Listo: ${[fin.creadas && cuantos(fin.creadas, "tarea creada", "tareas creadas"), fin.actualizadas && cuantos(fin.actualizadas, "actualizada", "actualizadas")].filter(Boolean).join(" y ")}.`
                    : "✓ ClickUp ya estaba al día."}
              </p>
              {fin.url && <a href={fin.url} target="_blank" className="underline">Abrir en ClickUp</a>}
            </div>
          )}
          {fin && fin.avisos.length > 0 && <ul className="list-disc space-y-1 pl-5 text-amber-700">{fin.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}

          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={cerrar}>Cerrar</button>
            {fin?.estado !== "listo" && (
              <button type="button" className="btn-primary" disabled={!!avance || !subobra} onClick={enviar}>
                {avance ? "Enviando…" : datos.enviado && !deNuevo ? "Actualizar en ClickUp" : "Enviar a ClickUp"}
              </button>
            )}
          </div>
        </div>
      )}
    </Ventana>
  );
}
