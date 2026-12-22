"use client";

import { useActionState, useState, startTransition } from "react";
import { importarPreciarioExcel, type ResultadoPreciario } from "@/app/presupuestos/admin/acciones";
import type { ResumenPreciario } from "@/lib/presupuestos/preciario";

const lista = (items: string[], max = 8) =>
  items.length > max ? `${items.slice(0, max).join(", ")} y ${items.length - max} más` : items.join(", ");

/** Renglones con lo que cambia en el preciario. */
export function DetallePreciario({ r }: { r: ResumenPreciario }) {
  return (
    <>
      <li>{r.filas} materiales en el Excel. Con precio o datos distintos: {r.actualizados}. Sin cambios: {r.sinCambios}.</li>
      {r.nuevos.length > 0 && <li>Nuevos: {r.nuevos.length} ({lista(r.nuevos)}).</li>}
      {r.rubrosNuevos.length > 0 && <li>Rubros nuevos: {lista(r.rubrosNuevos)}.</li>}
      {r.renombrados.length > 0 && <li>Cambian de nombre: {r.renombrados.length} ({lista(r.renombrados)}).</li>}
      {r.conservados.length > 0 && <li>Mantienen el rubro o la unidad que cambiaste en la app (el Excel trae el dato anterior): {r.conservados.length} ({lista(r.conservados)}).</li>}
      {r.unidadInvalida.length > 0 && <li>No se agregan porque la unidad no es de un material: {lista(r.unidadInvalida)}.</li>}
      {r.sinPrecio > 0 && <li>{r.sinPrecio} filas sin precio (conservan el precio actual).</li>}
      {r.ambiguos.length > 0 && <li>No se tocaron porque hay más de uno con ese nombre (agregá la unidad en el Excel): {lista(r.ambiguos)}.</li>}
    </>
  );
}

/** Subir un Excel de precios de materiales: primero muestra qué cambia y después se confirma. */
export function ImportarPreciario() {
  const [estado, accion, cargando] = useActionState<ResultadoPreciario, FormData>(importarPreciarioExcel, null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [nuevos, setNuevos] = useState(true);
  const [iva, setIva] = useState(true);

  const enviar = (modo: "previsualizar" | "aplicar") => {
    if (!archivo) return;
    const fd = new FormData();
    fd.set("archivo", archivo);
    fd.set("modo", modo);
    if (iva) fd.set("iva", "on");
    if (nuevos) fd.set("nuevos", "on");
    startTransition(() => accion(fd));
  };
  const r = estado?.ok ? estado.resumen : null;

  return (
    <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Actualizar precios desde Excel</h2>
      <p className="text-sm text-slate-600">
        El Excel tiene que tener una fila de encabezados con <b>MATERIAL</b> (o DESCRIPCIÓN) y <b>PRECIO</b>; si tiene
        <b> CÓDIGO</b>, <b>RUBRO</b>, <b>UNIDAD</b> o <b>PROVEEDOR</b> también se usan. Los materiales se reconocen por nombre
        y unidad (también por los nombres que tuvieron antes) o por código.
        Podés descargar el preciario actual como modelo.
      </p>
      <input type="file" accept=".xlsx,.xlsm" className="input" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={nuevos} onChange={(e) => setNuevos(e.target.checked)} />
        Agregar al preciario los materiales que todavía no están
      </label>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={iva} onChange={(e) => setIva(e.target.checked)} />
        Los precios del Excel incluyen IVA: guardarlos sin IVA
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" disabled={!archivo || cargando} onClick={() => enviar("previsualizar")}>
          {cargando ? "Leyendo..." : "1. Ver qué cambia"}
        </button>
        {estado?.ok && !estado.aplicado && (
          <button type="button" className="btn-primary" disabled={cargando} onClick={() => enviar("aplicar")}>
            2. Confirmar
          </button>
        )}
      </div>
      {estado && !estado.ok && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{estado.mensaje}</p>}
      {estado?.ok && r && (
        <div className={`space-y-1 rounded-xl p-3 text-sm ${estado.aplicado ? "bg-emerald-50 text-emerald-800" : "bg-sky-50 text-sky-800"}`}>
          <p className="font-semibold">
            {estado.aplicado ? `✓ Importado "${estado.archivo}".` : `Vista previa de "${estado.archivo}" (hoja ${r.hoja}, todavía no se guardó nada):`}
          </p>
          <ul className="list-disc space-y-0.5 pl-5">
            {estado.sinIva && <li>{estado.sinIva}</li>}
            <DetallePreciario r={r} />
          </ul>
        </div>
      )}
    </section>
  );
}
