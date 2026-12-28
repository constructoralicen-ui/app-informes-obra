"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { guardarContratistas } from "@/app/configuracion/proveedores/acciones";
import { Aviso } from "@/components/admin/Aviso";
import { CLASE_LISTADO, useListado } from "@/components/comparativas/useListado";
import { buscadorPropuesta, buscadorVinculado, rubrosDe, type DatosContratistas } from "@/lib/directorio";
import type { CampoFicha, Ficha } from "@/lib/fichas";
import { crearBuscador } from "@/lib/presupuestos/buscador";
import { claveTexto } from "@/lib/presupuestos/texto";

interface Proveedor { id: string; nombre: string; rubros: string[]; /** Rubros y otros datos, para encontrarlo también por eso. */ rubro: string; /** Contacto, razón social y demás datos escritos. */ otros: string; ficha: Ficha }

const ESCRITOS = ["text", "short_text", "text_area"];
const MAXIMO = 30;

/**
 * Qué proveedor del directorio es cada contratista: en ClickUp son listas separadas, sin relación. Con el vínculo, el
 * rubro sale del proveedor. Se guarda en la app y no cambia ClickUp. El rubro a mano es para los que no están en el directorio.
 */
export function VincularContratistas({ contratistas, campos, campoRubro, fichas, inicial, onEditar }: {
  contratistas: string[];
  campos: CampoFicha[];
  campoRubro: CampoFicha;
  fichas: Ficha[];
  inicial: DatosContratistas;
  onEditar: (f: Ficha) => void;
}) {
  const [guardado, setGuardado] = useState(inicial);
  /** Lo elegido y sin confirmar, por contratista. "" es que se sacó la propuesta. */
  const [elegidos, setElegidos] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; mensaje: string } | null>(null);
  const rubros = useMemo(() => [...new Set(campoRubro.opciones.map((o) => o.nombre.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")), [campoRubro]);

  const proveedores = useMemo<Proveedor[]>(() => {
    const escritos = campos.filter((c) => ESCRITOS.includes(c.tipo));
    return fichas.map((ficha) => {
      const suyos = rubrosDe(ficha, campoRubro);
      const otros = escritos.map((c) => ficha.valores[c.id] ?? "").join(" ");
      return { id: ficha.id, nombre: ficha.nombre, rubros: suyos, rubro: `${suyos.join(" ")} ${otros}`, otros, ficha };
    });
  }, [campos, campoRubro, fichas]);
  const porId = useMemo(() => new Map(proveedores.map((p) => [p.id, p])), [proveedores]);
  const buscar = useMemo(() => crearBuscador(proveedores), [proveedores]);
  const vinculados = useMemo(() => {
    const proveedorDe = buscadorVinculado(proveedores, guardado.vinculos);
    return contratistas.map((nombre) => ({ nombre, proveedor: proveedorDe(nombre) }));
  }, [contratistas, proveedores, guardado.vinculos]);
  const propuestas = useMemo(() => {
    const proponer = buscadorPropuesta(proveedores);
    return new Map(vinculados.filter((x) => !x.proveedor).map((x) => [x.nombre, proponer(x.nombre)]));
  }, [proveedores, vinculados]);

  const filas = vinculados.map((x) => ({ ...x, propuesta: propuestas.get(x.nombre), aMano: guardado.asignados[claveTexto(x.nombre)]?.[0] ?? "" }));
  const sueltos = filas.filter((x) => !x.proveedor && !x.aMano).sort((a, b) => Number(!a.propuesta) - Number(!b.propuesta));
  const sinRubro = filas.filter((x) => x.proveedor && !x.proveedor.rubros.length && !x.aMano);
  const listos = filas.filter((x) => (x.proveedor ? x.proveedor.rubros.length || x.aMano : x.aMano));
  const elegidoDe = (x: (typeof filas)[number]) => porId.get(elegidos[x.nombre] ?? x.propuesta?.id ?? "");
  const aConfirmar = sueltos.flatMap((x) => { const p = elegidoDe(x); return p ? [{ nombre: x.nombre, proveedorId: p.id }] : []; });
  if (!filas.length) return null;

  const guardar = async (cambios: Parameters<typeof guardarContratistas>[0]) => {
    setOcupado(true);
    setAviso(null);
    const r = await guardarContratistas(cambios).catch(() => ({ ok: false, mensaje: "No hubo respuesta. Recargá la página para ver si se guardó.", guardado: undefined }));
    if (r.guardado) setGuardado(r.guardado);
    setAviso(r);
    setOcupado(false);
  };
  const candidatos = (nombre: string) => (texto: string) => buscar(texto.trim() || nombre).slice(0, MAXIMO);
  const elegirRubro = (nombre: string, valor: string) => (
    <select value={valor} onChange={(e) => void guardar([{ nombre, rubro: e.target.value }])} disabled={ocupado} className="input w-52" aria-label={`Rubro de ${nombre}`}>
      <option value="">{valor ? "Sacar el rubro" : "No está: elegir rubro"}</option>
      {[...new Set([...(valor ? [valor] : []), ...rubros])].map((r) => <option key={r} value={r}>{r}</option>)}
    </select>
  );
  const pendientes = sueltos.length + sinRubro.length;

  return (
    <details className="card p-0" open={pendientes > 0}>
      <summary className="cursor-pointer px-5 py-3 font-semibold">Contratistas y su proveedor <span className={`font-normal ${pendientes ? "text-amber-700" : "text-slate-500"}`}>({pendientes ? `${pendientes} para completar` : "todos listos"})</span></summary>
      <div className="space-y-4 border-t border-slate-200 px-5 py-4 text-sm">
        <p className="text-slate-600">
          Al vincular un contratista con su proveedor, el rubro sale del directorio y así se agrupan en las comparativas. El vínculo se guarda en la app y no modifica ClickUp.
        </p>
        {aviso && <Aviso {...aviso} />}

        {sueltos.length > 0 && (
          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Sin vincular ({sueltos.length})</h3>
              <button type="button" className="btn-primary" disabled={ocupado || !aConfirmar.length} onClick={() => void guardar(aConfirmar)}>{ocupado ? "Guardando…" : `Confirmar ${aConfirmar.length} ${aConfirmar.length === 1 ? "vínculo" : "vínculos"}`}</button>
            </div>
            <p className="text-slate-500">Los que ya tienen proveedor son propuestas, por el nombre o por el contacto. Corregí o vaciá con la ✕ las que no sean, y confirmá todas juntas.</p>
            <ul className="max-h-[60vh] divide-y divide-slate-200 overflow-y-auto">
              {sueltos.map((x) => {
                const p = elegidoDe(x);
                return (
                  <li key={x.nombre} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2 pr-2">
                    <span className="min-w-48 flex-1">{x.nombre}</span>
                    <ElegirProveedor contratista={x.nombre} elegido={p} buscar={candidatos(x.nombre)} disabled={ocupado} onElegir={(id) => setElegidos((antes) => ({ ...antes, [x.nombre]: id }))} />
                    {p ? <span className="w-52 truncate text-slate-500" title={p.rubros.join(", ")}>{p.rubros.join(", ") || "Sin rubro en ClickUp"}</span> : elegirRubro(x.nombre, "")}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {sinRubro.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-semibold">Vinculados, pero el proveedor no tiene rubro ({sinRubro.length})</h3>
            <p className="text-slate-500">Al completarle el rubro al proveedor, también queda en ClickUp.</p>
            <ul className="max-h-[40vh] divide-y divide-slate-200 overflow-y-auto">
              {sinRubro.map((x) => (
                <li key={x.nombre} className="flex flex-wrap items-center justify-between gap-2 py-2 pr-2">
                  <span>{x.nombre}{x.proveedor!.nombre !== x.nombre && <span className="block text-xs text-slate-500">{x.proveedor!.nombre}</span>}</span>
                  <button type="button" className="btn-secondary" onClick={() => onEditar(x.proveedor!.ficha)}>Completar rubro</button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {listos.length > 0 && (
          <details>
            <summary className="cursor-pointer font-semibold text-celeste">Ver o cambiar los que ya tienen rubro ({listos.length})</summary>
            <ul className="mt-2 max-h-[60vh] divide-y divide-slate-200 overflow-y-auto">
              {listos.map((x) => (
                <li key={x.nombre} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2 pr-2">
                  <span className="min-w-48 flex-1">{x.nombre}</span>
                  <ElegirProveedor contratista={x.nombre} elegido={x.proveedor} buscar={candidatos(x.nombre)} disabled={ocupado} onElegir={(id) => void guardar([{ nombre: x.nombre, proveedorId: id }])} sinVaciar={!guardado.vinculos[claveTexto(x.nombre)]} />
                  {x.proveedor?.rubros.length ? <span className="w-52 truncate text-slate-500" title={x.proveedor.rubros.join(", ")}>{x.proveedor.rubros.join(", ")}</span> : elegirRubro(x.nombre, x.aMano)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </details>
  );
}

/** Buscador de un proveedor del directorio. Sin nada escrito, muestra los que más se parecen al contratista. */
function ElegirProveedor({ contratista, elegido, buscar, disabled, onElegir, sinVaciar }: {
  contratista: string;
  elegido: Proveedor | undefined;
  buscar: (texto: string) => Proveedor[];
  disabled: boolean;
  onElegir: (id: string) => void;
  /** El vínculo salió del nombre: se puede cambiar por otro, pero no hay nada que sacar. */
  sinVaciar?: boolean;
}) {
  const { campo, lugar, marcada, abrir, cerrar, flechas } = useListado<HTMLInputElement>(320);
  const [escrito, setEscrito] = useState<string | null>(null);
  const opciones = lugar ? buscar(escrito ?? "") : [];
  const salir = () => { setEscrito(null); cerrar(); };
  const elegir = (p: Proveedor) => { if (p.id !== elegido?.id) onElegir(p.id); salir(); };
  const id = `proveedor-de-${claveTexto(contratista).replace(/\W+/g, "-")}`;
  return (
    <span className="flex w-full items-center gap-1 sm:w-80">
      <input
        ref={campo}
        value={escrito ?? elegido?.nombre ?? ""}
        disabled={disabled}
        role="combobox"
        aria-expanded={!!lugar}
        aria-controls={id}
        aria-label={`Proveedor de ${contratista}`}
        placeholder="Buscá el proveedor"
        className="input min-w-0 flex-1"
        onFocus={(e) => { e.target.select(); abrir(); }}
        onClick={() => { if (!lugar) abrir(); }}
        onChange={(e) => { setEscrito(e.target.value); abrir(); }}
        onBlur={salir}
        onKeyDown={(e) => {
          if (e.key === "Escape") salir();
          else if (e.key === "Enter") { e.preventDefault(); if (opciones[marcada]) elegir(opciones[marcada]); }
          else flechas(e, opciones.length);
        }}
      />
      {elegido && !sinVaciar && <button type="button" disabled={disabled} onClick={() => onElegir("")} aria-label={`Sacar el proveedor de ${contratista}`} className="px-2 py-1 text-slate-500 hover:text-slate-900">✕</button>}
      {lugar && createPortal(
        <div id={id} data-sugerencias role="listbox" aria-label="Proveedores" style={lugar} onMouseDown={(e) => e.preventDefault()} className={CLASE_LISTADO}>
          {!opciones.length && <p className="px-3 pt-2 text-sm text-slate-500">{escrito?.trim() ? "Ningún proveedor coincide." : "Ninguno se parece: escribí para buscarlo."}</p>}
          {opciones.map((p, i) => (
            <button key={p.id} type="button" role="option" tabIndex={-1} aria-selected={i === marcada} onMouseDown={(e) => { e.preventDefault(); elegir(p); }} className={`block w-full px-3 py-1.5 text-left text-sm hover:bg-slate-200 ${i === marcada ? "bg-slate-200" : ""}`}>
              {p.nombre}
              <span className="block text-xs text-slate-500">{p.rubros.join(", ") || "Sin rubro"}</span>
            </button>
          ))}
        </div>,
        document.body,
      )}
    </span>
  );
}
