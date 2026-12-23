"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { resolverTareaNueva, sugerirRedacciones } from "@/app/configuracion/precios/acciones";
import { numeroCampo, UNIDADES } from "@/lib/presupuestos/formato";
import { UNIDADES_MATERIAL } from "@/lib/presupuestos/rubrosMateriales";
import { comoMaterial, sectorDeOrigen, type TareaNueva } from "@/lib/presupuestos/tareasNuevas";

interface Rubro { id: string; codigo: string; nombre: string }
interface Listas { rubros: Rubro[]; rubrosMateriales: Rubro[] }

const NO_GUARDO = "No se pudo guardar. Revisá la conexión y probá de nuevo.";
const fecha = (f: string) => new Date(f).toLocaleDateString("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" });

/** La sugerencia guardada, si se pidió para el texto que tiene ahora la tarea. */
const guardada = (t: TareaNueva) => (t.nombre_sugerido && t.sugerido_para === t.nombre ? t.nombre_sugerido : undefined);

/** Tareas pendientes de aprobar. Al abrir la página pide la redacción sugerida de las que todavía no la tienen. */
export function TareasNuevasPendientes({ tareas, ...listas }: { tareas: TareaNueva[] } & Listas) {
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [ia, setIa] = useState<"nada" | "buscando" | string>("nada");
  const pedidas = useRef(new Set<string>());
  // Sin la migración 024 no hay dónde guardarlas: no se piden
  const faltan = tareas.filter((t) => t.nombre_sugerido !== undefined && !guardada(t)).map((t) => t.id).join(",");

  useEffect(() => {
    const ids = faltan.split(",").filter((id) => id && !pedidas.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => pedidas.current.add(id));
    (async () => {
      setIa("buscando");
      const r = await sugerirRedacciones(ids).catch(() => ({ ok: false as const, mensaje: "No se pudo pedir la redacción sugerida." }));
      if (r.ok) setTextos((t) => ({ ...t, ...r.textos }));
      setIa(r.ok ? "nada" : r.mensaje);
    })();
  }, [faltan]);

  return (
    <div className="space-y-3">
      {ia !== "nada" && (
        <p role="status" className={`text-sm ${ia === "buscando" ? "text-celeste" : "text-amber-700"}`}>
          {ia === "buscando" ? "✨ Buscando una mejor redacción para cada tarea…" : ia}
        </p>
      )}
      {tareas.map((t) => <Pendiente key={t.id} t={t} sugerida={guardada(t) ?? textos[t.id]} {...listas} />)}
      <datalist id="unidades-tn">{UNIDADES.map((u) => <option key={u} value={u} />)}</datalist>
      <datalist id="unidades-tn-mat">{UNIDADES_MATERIAL.map((u) => <option key={u} value={u} />)}</datalist>
    </div>
  );
}

function Pendiente({ t, sugerida, rubros, rubrosMateriales }: { t: TareaNueva; sugerida?: string } & Listas) {
  const [nombre, setNombre] = useState(t.nombre);
  const [destino, setDestino] = useState<"madre" | "preciario">("madre");
  const [rubro, setRubro] = useState({ madre: t.rubro_id ?? "", preciario: "" });
  const [error, setError] = useState("");
  const [guardando, iniciar] = useTransition();
  const material = destino === "preciario";
  const propuesta = sugerida && (material ? comoMaterial(sugerida) : sugerida);
  const enviaOtro = t.autor_nombre && t.cargada_por && t.autor_nombre !== t.cargada_por;

  const enviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const datos = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    setError("");
    iniciar(async () => {
      const r = await resolverTareaNueva(datos).catch(() => ({ ok: false as const, mensaje: NO_GUARDO }));
      if (!r.ok) setError(r.mensaje);
    });
  };

  return (
    <form onSubmit={enviar} className="card space-y-3 p-4">
      <input type="hidden" name="id" value={t.id} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">{sectorDeOrigen(t.origen)}</span>
        <span>Cargada por <b className="font-semibold">{t.cargada_por ?? t.profiles?.nombre ?? t.profiles?.email ?? "un usuario que ya no está"}</b></span>
        <span className="text-slate-500">{fecha(t.created_at)}</span>
        {enviaOtro && <span className="text-slate-500">Enviada a aprobar por {t.autor_nombre}</span>}
        <span className="min-w-0 break-words text-xs text-slate-500">
          {t.informe_id ? <Link href={`/informes/${t.informe_id}`} className="text-celeste hover:underline">{t.origen ?? "Ver el informe"}</Link> : t.origen}
          {t.ubicaciones && ` · Ubicación: ${t.ubicaciones}`}
        </span>
      </div>

      <dl className="grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
        <dt className="text-slate-500">Texto original</dt>
        <dd className="break-words">«{t.texto_original ?? t.nombre}»</dd>
        {propuesta && (
          <>
            <dt className="text-slate-500">Redacción sugerida</dt>
            <dd className="break-words">
              {propuesta === t.nombre && propuesta === nombre ? (
                <span className="text-slate-500">La redacción ya está bien.</span>
              ) : (
                <>
                  {propuesta}{" "}
                  {propuesta === nombre ? (
                    <span className="whitespace-nowrap text-xs text-emerald-700">✓ en uso</span>
                  ) : (
                    <button type="button" onClick={() => setNombre(propuesta)} className="whitespace-nowrap font-semibold text-celeste hover:underline">Usar esta</button>
                  )}
                </>
              )}
            </dd>
          </>
        )}
      </dl>

      <label className="block">
        <span className="label">Cómo va a quedar</span>
        <input name="nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} className="input" />
      </label>

      <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4 min-[1400px]:grid-cols-[12rem_minmax(10rem,1fr)_5rem_8rem_8rem_minmax(8rem,1fr)_auto]">
        <label className="col-span-2 sm:col-span-1">
          <span className="label">Se agrega en</span>
          <select name="destino" value={destino} onChange={(e) => setDestino(e.target.value as typeof destino)} className="input px-2">
            <option value="madre">Planilla madre</option>
            {t.material_id !== undefined && <option value="preciario">Preciario de materiales</option>}
          </select>
        </label>
        <label className="col-span-2 sm:col-span-1">
          <span className="label">Rubro</span>
          <select name="rubro_id" value={rubro[destino]} onChange={(e) => setRubro((r) => ({ ...r, [destino]: e.target.value }))} className="input px-2">
            <option value="">Elegí el rubro</option>
            {(material ? rubrosMateriales : rubros).map((r) => <option key={r.id} value={r.id}>{r.codigo} - {r.nombre}</option>)}
          </select>
        </label>
        <label>
          <span className="label">Unidad</span>
          <input name="unidad" defaultValue={t.unidad ?? ""} list={material ? "unidades-tn-mat" : "unidades-tn"} className="input px-2" />
        </label>
        <label>
          <span className="label">{material ? "$ s/IVA" : "$ Mat. s/IVA"}</span>
          <input name="precio_material" defaultValue={numeroCampo(t.precio_material)} inputMode="decimal" className="input px-2 text-right" />
        </label>
        {!material && (
          <label>
            <span className="label">$ M.O. s/IVA</span>
            <input name="precio_mano_obra" defaultValue={numeroCampo(t.precio_mano_obra)} inputMode="decimal" className="input px-2 text-right" />
          </label>
        )}
        <label className={material ? "min-[1400px]:col-span-2" : ""}>
          <span className="label">Observaciones</span>
          <input name="observaciones" defaultValue={t.observaciones ?? ""} className="input px-2" />
        </label>
        <div className="col-span-2 flex justify-end gap-2 sm:col-span-4 min-[1400px]:col-span-1">
          <button name="accion" value="aprobar" disabled={guardando} className="btn-primary px-3">{guardando ? "Guardando…" : "✓ Aprobar"}</button>
          <button name="accion" value="rechazar" disabled={guardando} className="btn-secondary px-3 text-red-600">✕ Rechazar</button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
