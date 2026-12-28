"use client";

import { useMemo, useState } from "react";
import { guardarRubrosContratistas } from "@/app/configuracion/proveedores/acciones";
import { Aviso } from "@/components/admin/Aviso";
import { Ventana } from "@/components/presupuestos/Ventana";
import { buscadorDirectorio, buscadorParecido, rubrosDe, type RubrosAsignados } from "@/lib/directorio";
import type { LecturaExcel } from "@/lib/excelContratistas";
import type { CampoFicha, Ficha } from "@/lib/fichas";
import { claveTexto } from "@/lib/presupuestos/texto";

/**
 * Rubro de los contratistas que no lo tienen en el directorio, para separarlos en las comparativas. Se completa con un
 * Excel o de a uno. Queda guardado en la app: no crea ni cambia proveedores en ClickUp. Si después el directorio dice
 * el rubro, vale el del directorio.
 */
export function ContratistasSinRubro({ contratistas, campo, fichas, iniciales }: {
  contratistas: string[];
  campo: CampoFicha;
  fichas: Ficha[];
  iniciales: RubrosAsignados;
}) {
  const [asignados, setAsignados] = useState(iniciales);
  const [ocupado, setOcupado] = useState(false);
  const [lectura, setLectura] = useState<LecturaExcel | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; mensaje: string } | null>(null);
  const rubros = useMemo(() => [...new Set(campo.opciones.map((o) => o.nombre.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")), [campo]);

  const sinDirectorio = useMemo(() => {
    const enDirectorio = buscadorDirectorio(fichas);
    const parecido = buscadorParecido(fichas);
    return contratistas.flatMap((nombre) => {
      const ficha = enDirectorio(nombre);
      if (ficha && rubrosDe(ficha, campo).length) return [];
      const otra = ficha ?? parecido(nombre);
      return [{ nombre, parecido: otra?.nombre ?? "", sugeridos: otra ? rubrosDe(otra, campo) : [] }];
    });
  }, [contratistas, campo, fichas]);
  const lista = sinDirectorio.map((x) => ({ ...x, rubros: asignados[claveTexto(x.nombre)] ?? [] }));
  const faltan = lista.filter((x) => !x.rubros.length).length;
  if (!lista.length) return null;

  const guardar = async (cambios: { nombre: string; rubros: string[] }[]) => {
    setOcupado(true);
    setAviso(null);
    const r = await guardarRubrosContratistas(cambios).catch(() => ({ ok: false, mensaje: "No hubo respuesta. Recargá la página para ver si se guardó.", asignados: undefined }));
    if (r.asignados) setAsignados(r.asignados);
    setAviso(r);
    setOcupado(false);
  };
  const descargar = async () => {
    setOcupado(true);
    setAviso(null);
    try {
      const { armarExcel } = await import("@/lib/excelContratistas");
      const filas = lista
        .map((x) => ({
          nombre: x.nombre,
          rubros: x.rubros.length ? x.rubros : x.sugeridos.slice(0, 2),
          parecido: x.parecido && x.parecido !== x.nombre ? `${x.parecido}${x.sugeridos.length ? ` (${x.sugeridos.join(", ")})` : ""}` : "",
          sugerido: !x.rubros.length && x.sugeridos.length > 0,
        }));
      const url = URL.createObjectURL(await armarExcel(filas, rubros));
      const a = document.createElement("a");
      a.href = url;
      a.download = "Contratistas por rubro.xlsx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      console.error(e);
      setAviso({ ok: false, mensaje: "No se pudo armar el Excel. Probá de nuevo." });
    }
    setOcupado(false);
  };
  const subir = async (archivo: File) => {
    setOcupado(true);
    setAviso(null);
    try {
      const { leerExcel } = await import("@/lib/excelContratistas");
      setLectura(await leerExcel(await archivo.arrayBuffer(), lista.map((x) => x.nombre), rubros));
    } catch (e) {
      setAviso({ ok: false, mensaje: e instanceof Error && e.message.startsWith("No es el Excel") ? e.message : "No se pudo leer el archivo. Tiene que ser el Excel (.xlsx) que se descarga de acá." });
    }
    setOcupado(false);
  };

  return (
    <details className="card p-0" open={faltan > 0}>
      <summary className="cursor-pointer px-5 py-3 font-semibold">Contratistas sin rubro <span className={`font-normal ${faltan ? "text-amber-700" : "text-slate-500"}`}>({faltan})</span></summary>
      <div className="space-y-3 border-t border-slate-200 px-5 py-4">
        <p className="text-sm text-slate-600">
          En las comparativas aparecen al final, como &quot;Sin rubro&quot;. Descargá el Excel, elegí el rubro de cada uno en la lista desplegable y volvé a subirlo acá. Se guarda en la app y no modifica ClickUp.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" disabled={ocupado} onClick={() => void descargar()}>⬇ Descargar Excel</button>
          <label className={`btn-primary cursor-pointer focus-within:ring-2 focus-within:ring-white ${ocupado ? "pointer-events-none opacity-50" : ""}`}>
            ⬆ Subir Excel completo
            <input type="file" accept=".xlsx" className="sr-only" disabled={ocupado} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void subir(f); }} />
          </label>
        </div>
        {aviso && <Aviso {...aviso} />}
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-celeste">Ver la lista y completar de a uno</summary>
          <ul className="mt-2 max-h-[60vh] divide-y divide-slate-200 overflow-y-auto">
            {[...lista].sort((a, b) => Number(!!a.rubros.length) - Number(!!b.rubros.length)).map((x) => (
              <li key={x.nombre} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2 pr-2 text-sm">
                <span className="min-w-52 flex-1">
                  {x.nombre}
                  {x.parecido && x.parecido !== x.nombre && <span className="block text-xs text-slate-500">Parecido en el directorio: {x.parecido}{x.sugeridos.length > 0 && ` (${x.sugeridos.join(", ")})`}</span>}
                  {x.rubros.length > 1 && <span className="block text-xs text-slate-500">También: {x.rubros.slice(1).join(", ")}</span>}
                </span>
                <select
                  value={x.rubros[0] ?? ""}
                  onChange={(e) => void guardar([{ nombre: x.nombre, rubros: e.target.value ? [...new Set([e.target.value, ...x.rubros.slice(1)])] : [] }])}
                  disabled={ocupado}
                  className="input w-64"
                  aria-label={`Rubro de ${x.nombre}`}
                >
                  <option value="">Elegí el rubro</option>
                  {[...new Set([...x.rubros.slice(0, 1), ...rubros])].map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </li>
            ))}
          </ul>
        </details>
      </div>

      {lectura && (
        <Ventana titulo="Revisá antes de guardar" onCerrar={() => setLectura(null)}>
          <p className="text-sm text-slate-600">
            {lectura.cambios.length} {lectura.cambios.length === 1 ? "contratista tiene" : "contratistas tienen"} rubro en el Excel{lectura.sinRubro > 0 && ` y ${lectura.sinRubro} ${lectura.sinRubro === 1 ? "sigue" : "siguen"} sin completar`}. Los que están sin completar no cambian.
          </p>
          {lectura.problemas.length > 0 && (
            <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              <p className="font-semibold">Esto no se va a guardar:</p>
              <ul className="list-inside list-disc">{lectura.problemas.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
          <ul className="divide-y divide-slate-200 text-sm">
            {lectura.cambios.map((x) => <li key={x.nombre} className="flex justify-between gap-4 py-1.5"><span>{x.nombre}</span><span className="text-right text-celeste">{x.rubros.join(", ")}</span></li>)}
          </ul>
          <div className="sticky bottom-0 flex justify-end gap-2 bg-panel py-2">
            <button type="button" className="btn-secondary" onClick={() => setLectura(null)}>Cancelar</button>
            <button type="button" className="btn-primary" disabled={!lectura.cambios.length} onClick={() => { void guardar(lectura.cambios); setLectura(null); }}>Guardar {lectura.cambios.length}</button>
          </div>
        </Ventana>
      )}
    </details>
  );
}
