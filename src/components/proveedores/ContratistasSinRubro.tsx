"use client";

import { useMemo, useState } from "react";
import { agregarProveedor, guardarProveedor } from "@/app/configuracion/proveedores/acciones";
import { buscadorDirectorio, tieneValor } from "@/lib/directorio";
import type { CampoFicha, Ficha } from "@/lib/fichas";

/**
 * Contratistas que en las comparativas quedan como "Sin rubro". Al elegirles uno se guarda en el directorio de ClickUp;
 * al que no está en el directorio, se lo agrega.
 */
export function ContratistasSinRubro({ contratistas, campo, fichas, onGuardada }: {
  contratistas: string[];
  campo: CampoFicha;
  fichas: Ficha[];
  onGuardada: (f: Ficha) => void;
}) {
  const [guardando, setGuardando] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const faltan = useMemo(() => {
    const buscar = buscadorDirectorio(fichas);
    return contratistas.map((nombre) => ({ nombre, ficha: buscar(nombre) })).filter((x) => !tieneValor(x.ficha, campo));
  }, [contratistas, campo, fichas]);
  if (!faltan.length) return null;

  const elegir = async (nombre: string, ficha: Ficha | undefined, opcion: string) => {
    setGuardando(nombre);
    const r = await (ficha
      ? guardarProveedor(ficha.id, null, { [campo.id]: { antes: ficha.valores[campo.id] ?? "", ahora: opcion } })
      : agregarProveedor(nombre, { [campo.id]: opcion })
    ).catch(() => ({ ok: false, mensaje: "No hubo respuesta. Tocá Actualizar para ver si se guardó.", ficha: undefined }));
    setErrores((e) => ({ ...e, [nombre]: r.ok ? "" : r.mensaje }));
    if (r.ficha) onGuardada(r.ficha);
    setGuardando(null);
  };

  return (
    <details className="card p-0">
      <summary className="cursor-pointer px-5 py-3 font-semibold">Contratistas sin rubro <span className="font-normal text-amber-700">({faltan.length})</span></summary>
      <div className="border-t border-slate-200 px-5 py-3">
        <p className="mb-2 text-sm text-slate-600">En las comparativas aparecen al final del desplegable, como &quot;Sin rubro&quot;. Elegile el rubro a cada uno: se guarda en ClickUp.</p>
        <ul className="max-h-[60vh] divide-y divide-slate-200 overflow-y-auto">
          {faltan.map(({ nombre, ficha }) => (
            <li key={nombre} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2 text-sm">
              <span className="min-w-52 flex-1">
                {nombre}
                <span className="block text-xs text-slate-500">
                  {!ficha ? "No está en el directorio: al elegir el rubro se agrega" : ficha.nombre !== nombre ? `En el directorio: ${ficha.nombre}` : ""}
                </span>
                {errores[nombre] && <span role="alert" className="block text-xs text-red-600">{errores[nombre]}</span>}
              </span>
              <select value="" onChange={(e) => void elegir(nombre, ficha, e.target.value)} disabled={!!guardando} className="input w-64" aria-label={`Rubro de ${nombre}`}>
                <option value="">{guardando === nombre ? "Guardando…" : "Elegí el rubro"}</option>
                {campo.opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
              </select>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
