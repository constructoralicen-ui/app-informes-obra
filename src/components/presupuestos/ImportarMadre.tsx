"use client";

import { useActionState, useState, startTransition } from "react";
import { importarMadre, type ResultadoImportacion } from "@/app/presupuestos/admin/acciones";
import { DetallePreciario } from "./ImportarPreciario";

const lista = (items: string[], max = 8) =>
  items.length > max ? `${items.slice(0, max).join(", ")} y ${items.length - max} más` : items.join(", ");

/** Subir el Excel madre: primero muestra qué cambia y después se confirma. */
export function ImportarMadre({ ultima, tieneConsumos }: { ultima: string | null; tieneConsumos: boolean }) {
  const [estado, accion, cargando] = useActionState<ResultadoImportacion, FormData>(importarMadre, null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [precios, setPrecios] = useState(true);
  const [preciario, setPreciario] = useState(true);
  const [iva, setIva] = useState(true);
  // Con consumos ya cargados queda destildado, para no pisar lo editado en la app
  const [consumos, setConsumos] = useState(!tieneConsumos);

  const enviar = (modo: "previsualizar" | "aplicar") => {
    if (!archivo) return;
    const fd = new FormData();
    fd.set("archivo", archivo);
    fd.set("modo", modo);
    if (precios) fd.set("precios", "on");
    if (preciario) fd.set("preciario", "on");
    if (iva) fd.set("iva", "on");
    if (consumos) fd.set("consumos", "on");
    startTransition(() => accion(fd));
  };

  const r = estado?.ok ? estado.resumen : null;
  return (
    <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Actualizar desde Excel</h2>
      <p className="text-sm text-slate-600">
        Subí la planilla madre (.xlsx o .xlsm). Se leen las hojas <b>LISTA MADRE</b> (rubros, tareas, unidad, precio de
        materiales y de mano de obra) <b>MATERIALES POR TAREAS</b> y <b>PRECIARIO</b>. Antes de guardar te muestro qué cambia.
        Las tareas que ya no estén en el Excel no se borran: quedan desactivadas.
        {ultima && ` Última importación: ${ultima}.`}
      </p>
      <input
        type="file"
        accept=".xlsx,.xlsm"
        className="input"
        onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
      />
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-700">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={precios} onChange={(e) => setPrecios(e.target.checked)} />
          Actualizar precios (las celdas vacías conservan el precio actual)
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={preciario} onChange={(e) => setPreciario(e.target.checked)} />
          Actualizar el preciario de materiales
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={iva} onChange={(e) => setIva(e.target.checked)} />
          Los precios de materiales del Excel incluyen IVA: guardarlos sin IVA (la mano de obra no se toca)
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={consumos} onChange={(e) => setConsumos(e.target.checked)} />
          Reemplazar los consumos de materiales con los del Excel{tieneConsumos && " (pisa lo que editaste en Materiales por tarea)"}
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" disabled={!archivo || cargando} onClick={() => enviar("previsualizar")}>
          {cargando ? "Leyendo..." : "1. Ver qué cambia"}
        </button>
        {estado?.ok && !estado.aplicado && (
          <button type="button" className="btn-primary" disabled={cargando} onClick={() => enviar("aplicar")}>
            2. Confirmar importación
          </button>
        )}
      </div>

      {estado && !estado.ok && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{estado.mensaje}</p>}
      {estado?.ok && r && (
        <div className={`space-y-1 rounded-xl p-3 text-sm ${estado.aplicado ? "bg-emerald-50 text-emerald-800" : "bg-sky-50 text-sky-800"}`}>
          <p className="font-semibold">
            {estado.aplicado ? `✓ Importado "${estado.archivo}".` : `Vista previa de "${estado.archivo}" (todavía no se guardó nada):`}
          </p>
          <ul className="list-disc space-y-0.5 pl-5">
            <li>{r.rubros} rubros y {r.tareas} tareas en el Excel.</li>
            {r.rubrosNuevos.length > 0 && <li>Rubros nuevos: {lista(r.rubrosNuevos)}.</li>}
            <li>
              Tareas nuevas: {r.tareasNuevas}. Con cambios de nombre, unidad u orden: {r.tareasModificadas}. Con precio
              distinto: {r.preciosCambiados}.
            </li>
            {estado.sinIva && <li>{estado.sinIva}</li>}
            {r.tareasSinPrecio > 0 && <li>{r.tareasSinPrecio} tareas no tienen precio en el Excel.</li>}
            {r.tareasQueSalen.length > 0 && <li>Se desactivan {r.tareasQueSalen.length}: {lista(r.tareasQueSalen)}.</li>}
            {consumos && (
              <li>
                Consumos de materiales: {r.consumos}
                {r.materialesNuevos > 0 && ` (${r.materialesNuevos} materiales nuevos)`}.
                {r.consumosSinTarea.length > 0 && ` No encontré en la madre estas tareas de consumos: ${lista(r.consumosSinTarea)}.`}
              </li>
            )}
            {estado.preciario && (
              <li>
                Preciario:
                <ul className="list-disc pl-5"><DetallePreciario r={estado.preciario} /></ul>
              </li>
            )}
            {r.avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
