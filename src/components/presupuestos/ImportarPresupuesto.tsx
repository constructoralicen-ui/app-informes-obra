"use client";

import { useMemo, useState, useTransition } from "react";
import { coincidenciasArchivo, crearImportado, leerArchivo } from "@/app/presupuestos/importar/acciones";
import type { ConsumoMaterial } from "@/lib/presupuestos/calculo";
import { IVA_MATERIALES } from "@/lib/presupuestos/iva";
import type { PresupuestoLeido } from "@/lib/presupuestos/leerPresupuesto";
import { buscadorParecidas, claveUnidad, opcionParecida } from "@/lib/presupuestos/parecidas";
import { claveTexto } from "@/lib/presupuestos/texto";
import { ConfirmarTareas, type Inicial, type Rubros } from "./ConfirmarTareas";

/** El servidor no recibe archivos más grandes. */
const MAXIMO_MB = 4;

interface Leido extends PresupuestoLeido {
  archivo: string;
}

export function ImportarPresupuesto({ rubros, consumos, obras }: { rubros: Rubros; consumos: ConsumoMaterial[]; obras: { id: string; nombre: string }[] }) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [leido, setLeido] = useState<Leido | null>(null);
  const [error, setError] = useState("");
  const [leyendo, iniciar] = useTransition();
  const [obra, setObra] = useState("");
  const [delArchivo, setDelArchivo] = useState(false);
  const [conIva, setConIva] = useState(false);
  const [unicoEs, setUnicoEs] = useState<"mano_obra" | "material">("mano_obra");
  const [revisando, setRevisando] = useState(false);

  const leer = () => {
    if (!archivo) return;
    setError("");
    if (archivo.size > MAXIMO_MB * 1024 * 1024) return setError(`El archivo pesa más de ${MAXIMO_MB} MB. Si tiene fotos o logos, sacalos y probá de nuevo.`);
    const datos = new FormData();
    datos.set("archivo", archivo);
    iniciar(async () => {
      try {
        const r = await leerArchivo(datos);
        if (!r.ok) return setError(r.mensaje);
        setLeido({ ...r.leido, archivo: archivo.name });
        setConIva(r.leido.conIva);
      } catch {
        setError("Se cortó la conexión mientras se leía el archivo. Probá de nuevo.");
      }
    });
  };

  const tienePrecio = (t: PresupuestoLeido["tareas"][number]) => !!(t.material || t.mano_obra || t.precio);
  const conPrecio = leido?.tareas.filter(tienePrecio).length ?? 0;
  const sinSeparar = leido?.tareas.some((t) => t.precio && !t.material && !t.mano_obra) ?? false;

  /** Cada tarea del archivo con las más parecidas de la lista madre, por sus palabras. */
  const iniciales = useMemo((): Inicial[] => {
    if (!leido || !revisando) return [];
    const madre = rubros.flatMap((r) => r.tareas.map((t) => ({ id: t.id, nombre: t.nombre, unidad: t.unidad, rubro: r.nombre })));
    const parecidas = buscadorParecidas(madre);
    const iguales = new Map<string, typeof madre>();
    for (const t of madre) iguales.set(claveTexto(t.nombre), [...(iguales.get(claveTexto(t.nombre)) ?? []), t]);
    const nombresRubros = rubros.map((r) => r.nombre);
    const neto = (n: number | null) => (n == null ? null : Math.round((conIva ? n / (1 + IVA_MATERIALES) : n) * 100) / 100);
    return leido.tareas.map((t, n) => {
      const rubro = opcionParecida(t.rubro ?? "", nombresRubros);
      const mismaUnidad = (id: string) => claveUnidad(madre.find((m) => m.id === id)?.unidad) === claveUnidad(t.unidad);
      // Con el mismo texto puede haber varias: primero la del mismo rubro
      const igual = (iguales.get(claveTexto(t.nombre)) ?? []).sort((a, b) => Number(b.rubro === rubro) - Number(a.rubro === rubro)).map((m) => m.id);
      const opciones = [...new Set([...igual, ...parecidas(t.nombre, t.rubro)])].slice(0, 3);
      const separado = t.material != null || t.mano_obra != null;
      return {
        tarea: {
          id: String(n), titulo: t.nombre, rubro: t.rubro, unidad: t.unidad, cantidad: t.cantidad, ubicacion: t.ubicacion,
          ...(tienePrecio(t)
            ? {
                material: neto(separado ? t.material : unicoEs === "material" ? t.precio : null),
                mano_obra: neto(separado ? t.mano_obra : unicoEs === "mano_obra" ? t.precio : null),
              }
            : {}),
        },
        opciones,
        // Con otra unidad es otro trabajo: entra como vino, con las parecidas a mano para elegir
        elegida: opciones.find((id) => !t.unidad || mismaUnidad(id)) ?? null,
        rubro_id: rubros.find((r) => r.nombre === rubro)?.id ?? null,
        confianza: igual.length && (!t.unidad || mismaUnidad(igual[0])) ? "alta" : "baja",
      };
    });
  }, [leido, revisando, rubros, conIva, unicoEs]);

  if (leido && revisando)
    return (
      <div className="space-y-4">
        <button type="button" className="text-sm text-celeste hover:underline" onClick={() => { if (confirm("Se pierde lo que revisaste. ¿Volver?")) setRevisando(false); }}>← Volver a las opciones</button>
        <ConfirmarTareas
          fuente="archivo"
          tipo="presupuesto"
          tituloInicial={leido.titulo ?? leido.archivo.replace(/\.[^.]+$/, "")}
          iniciales={iniciales}
          rubros={rubros}
          consumos={consumos}
          preciosDelArchivo={delArchivo}
          sugerirAlEntrar={false}
          sugerencias={async (ids) => {
            const buscadas = new Set(ids);
            const r = await coincidenciasArchivo(iniciales.filter((i) => buscadas.has(i.tarea.id)).map(({ tarea: t }) => ({ id: t.id, titulo: t.titulo, rubro: t.rubro, unidad: t.unidad })));
            if (!r) throw new Error();
            return r;
          }}
          guardar={(d) => crearImportado({ titulo: d.titulo, obra_id: obra || null, archivo: leido.archivo, filas: d.filas })}
          destino={(id) => `/presupuestos/${id}`}
        />
      </div>
    );

  if (leido) {
    const lugares = new Set(leido.tareas.map((t) => claveTexto(t.ubicacion)).filter(Boolean)).size;
    const sinCantidad = leido.tareas.filter((t) => !t.cantidad).length;
    return (
      <section className="card max-w-3xl space-y-5 text-sm">
        <div>
          <h2 className="text-lg font-semibold">Leí {leido.tareas.length} {leido.tareas.length === 1 ? "tarea" : "tareas"} de «{leido.archivo}»</h2>
          <p className="text-slate-600">
            {[
              `${new Set(leido.tareas.map((t) => claveTexto(t.rubro ?? "")).values()).size} rubros`,
              lugares ? `${lugares} ${lugares === 1 ? "ubicación" : "ubicaciones"}` : "sin ubicaciones",
              conPrecio ? `${conPrecio} con precio` : "sin precios",
              sinCantidad ? `${sinCantidad} sin cantidad` : "",
            ].filter(Boolean).join(" · ")}
            {leido.conIA && ". Lo leyó la IA: controlá las cantidades."}
          </p>
        </div>
        <label className="block max-w-md">
          <span className="label">Obra</span>
          <select className="input" value={obra} onChange={(e) => setObra(e.target.value)}>
            <option value="">Sin obra (se puede elegir después)</option>
            {obras.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </select>
        </label>
        {conPrecio > 0 && (
          <fieldset className="space-y-2">
            <legend className="label">Precios de las tareas que están en la lista madre</legend>
            <label className="flex items-center gap-2"><input type="radio" name="precios" checked={!delArchivo} onChange={() => setDelArchivo(false)} /> Los de la app, de hoy</label>
            <label className="flex items-center gap-2"><input type="radio" name="precios" checked={delArchivo} onChange={() => setDelArchivo(true)} /> Los que trae el archivo</label>
            <p className="text-slate-500">Las tareas que no están en la lista madre entran con el precio del archivo.</p>
            <label className="flex items-center gap-2"><input type="checkbox" checked={conIva} onChange={(e) => setConIva(e.target.checked)} /> Los precios del archivo incluyen IVA (se guardan sin IVA)</label>
            {sinSeparar && (
              <label className="block max-w-md">
                <span className="label">El archivo trae un solo precio por tarea: cargarlo como</span>
                <select className="input" value={unicoEs} onChange={(e) => setUnicoEs(e.target.value as typeof unicoEs)}>
                  <option value="mano_obra">Mano de obra</option>
                  <option value="material">Materiales</option>
                </select>
              </label>
            )}
          </fieldset>
        )}
        <div className="flex gap-2">
          <button type="button" className="btn-primary" onClick={() => setRevisando(true)}>Revisar las tareas</button>
          <button type="button" className="btn-secondary" onClick={() => { setLeido(null); setArchivo(null); }}>Elegir otro archivo</button>
        </div>
      </section>
    );
  }

  return (
    <section className="card max-w-3xl space-y-4">
      <p className="text-sm text-slate-600">Subí un presupuesto en Excel o PDF. La app saca las tareas, las compara con la lista madre y, después de que las revises, crea el presupuesto.</p>
      <input type="file" aria-label="Presupuesto en Excel o PDF" accept=".xlsx,.xlsm,.pdf" className="input" disabled={leyendo} onChange={(e) => { setArchivo(e.target.files?.[0] ?? null); setError(""); }} />
      <p className="text-xs text-slate-500">Un Excel con los títulos TAREA, UNIDAD y CANTIDAD se lee sin costo. Los PDF y los Excel con otro formato los lee la IA.</p>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <button type="button" className="btn-primary" disabled={!archivo || leyendo} onClick={leer}>{leyendo ? "Leyendo… un PDF largo puede tardar unos minutos" : "Leer el archivo"}</button>
    </section>
  );
}
