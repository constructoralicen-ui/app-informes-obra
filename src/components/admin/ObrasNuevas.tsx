"use client";

import { useState, useTransition } from "react";
import { vincularObra, type Resultado } from "@/app/acciones";
import { buscarObrasNuevas, ignorarObra, sumarObra } from "@/app/configuracion/aprobar/obras-nuevas/acciones";
import type { ObraAsociada, ObraNueva } from "@/lib/obrasNuevas";
import { Aviso } from "./Aviso";
import { CampoOpcion } from "./CampoOpcion";

/** Las obras de ClickUp que faltan en la app, para sumarlas o descartarlas. */
export function ObrasNuevas({ porConfirmar, nuevas, ignoradas, sinLista, opciones }: { porConfirmar: ObraAsociada[]; nuevas: ObraNueva[]; ignoradas: ObraNueva[]; sinLista: ObraAsociada[]; opciones: string[] }) {
  // El aviso va acá arriba: al sumar una obra, su recuadro desaparece
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [ocupado, iniciar] = useTransition();
  const hacer = (accion: () => Promise<Resultado>) => {
    setResultado(null);
    iniciar(async () => {
      try {
        setResultado(await accion());
      } catch {
        setResultado({ ok: false, mensaje: "No se pudo guardar. Revisá la conexión y probá de nuevo." });
      }
    });
  };

  return (
    <div className="space-y-3">
      <button type="button" disabled={ocupado} onClick={() => hacer(buscarObrasNuevas)} className="btn-secondary">
        {ocupado ? "Un momento…" : "Buscar de nuevo en ClickUp"}
      </button>
      {resultado && <Aviso {...resultado} />}
      {!nuevas.length && !porConfirmar.length && <p className="card text-sm text-slate-500">No hay obras nuevas ni vinculaciones para revisar.</p>}
      {porConfirmar.length > 0 && <h2 className="text-lg font-semibold">Vinculaciones para confirmar ({porConfirmar.length})</h2>}
      {porConfirmar.map((o) => <Vinculacion key={`${o.id}:${o.opcion}`} obra={o} opciones={opciones} ocupado={ocupado} hacer={hacer} />)}
      {nuevas.length > 0 && <h2 className="text-lg font-semibold">Obras nuevas ({nuevas.length})</h2>}
      {nuevas.map((o) => <Propuesta key={o.clave} obra={o} sinLista={sinLista} opciones={opciones} ocupado={ocupado} hacer={hacer} />)}
      {ignoradas.length > 0 && (
        <details className="card py-3 text-sm">
          <summary className="cursor-pointer font-semibold">Marcadas como «No es una obra» ({ignoradas.length})</summary>
          <ul className="mt-2 divide-y divide-slate-200">
            {ignoradas.map((o) => (
              <li key={o.clave} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 break-words">{o.lista?.nombre ?? o.nombre}</span>
                <button type="button" disabled={ocupado} onClick={() => hacer(() => ignorarObra(o.clave, false))} className="btn-secondary shrink-0 px-3 py-1.5 text-xs">Volver a mostrar</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** Una obra de la app a la que le falta confirmar su opción del desplegable Obra. */
function Vinculacion({ obra, opciones, ocupado, hacer }: { obra: ObraAsociada; opciones: string[]; ocupado: boolean; hacer: (accion: () => Promise<Resultado>) => void }) {
  const [opcion, setOpcion] = useState(obra.opcion ?? "");
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); hacer(() => vincularObra(obra.id, obra.lista ?? "", opcion)); }}
      className="card grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
    >
      <div className="min-w-0 self-center">
        <p className="break-words font-semibold">{obra.nombre}</p>
        {obra.nombreLista && obra.nombreLista !== obra.nombre && <p className="break-words text-xs text-slate-500">Lista de ClickUp: {obra.nombreLista}</p>}
        <p className="text-xs text-slate-500">{obra.opcion ? "Esta opción del desplegable parece ser la suya." : "Ninguna opción del desplegable se le parece: elegila."}</p>
      </div>
      <CampoOpcion opciones={opciones} valor={opcion} cambiar={setOpcion} obra={obra.nombre} />
      <button disabled={ocupado || !opcion} className="btn-primary disabled:opacity-40">Vincular</button>
    </form>
  );
}

function Propuesta({ obra, sinLista, opciones, ocupado, hacer }: { obra: ObraNueva; sinLista: ObraAsociada[]; opciones: string[]; ocupado: boolean; hacer: (accion: () => Promise<Resultado>) => void }) {
  const [obraId, setObraId] = useState(obra.parecida ?? "");
  const { lista } = obra;
  const [nombre, setNombre] = useState(obra.nombre);
  const opcionPara = (id: string) => (id ? sinLista.find((o) => o.id === id)?.opcion : obra.opcion) ?? "";
  const [opcion, setOpcion] = useState(opcionPara(obra.parecida ?? ""));
  // Si mientras tanto esa obra recibió otra lista, ya no se puede elegir
  const elegida = sinLista.some((o) => o.id === obraId) ? obraId : "";

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); hacer(() => sumarObra({ lista: lista?.id ?? null, nombre, obraId: elegida || null, opcion: opcion || null })); }}
      className="card space-y-3"
    >
      <div>
        <p className="break-words font-semibold">{lista?.nombre ?? obra.nombre}</p>
        <p className="text-xs text-slate-500">
          {lista ? <>Lista de ClickUp{lista.carpeta && <> · carpeta {lista.carpeta}</>}</> : "Está en el desplegable Obra de ClickUp, pero no se encontró su lista: la podés vincular después."}
        </p>
      </div>
      <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {lista && sinLista.length > 0 && (
          <label>
            <span className="label">En la app es</span>
            <select value={elegida} onChange={(e) => { setObraId(e.target.value); setOpcion(opcionPara(e.target.value)); }} className="input">
              <option value="">Una obra nueva</option>
              {sinLista.map((o) => <option key={o.id} value={o.id}>{o.nombre}{o.activa ? "" : " (archivada)"}</option>)}
            </select>
          </label>
        )}
        <label>
          <span className="label">{elegida ? "Pasa a llamarse" : "Nombre en la app"}</span>
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} required className="input" />
        </label>
        <CampoOpcion opciones={opciones} valor={opcion} cambiar={setOpcion} obra={obra.nombre} />
      </div>
      {!opcion && (
        <p className="text-xs text-amber-600">Elegí qué opción del desplegable Obra le corresponde. Si todavía no está, agregala en ClickUp y tocá «Buscar de nuevo en ClickUp».</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button disabled={ocupado} className="btn-primary">{elegida ? "Vincular con esa obra" : "+ Sumar obra"}</button>
        <button type="button" disabled={ocupado} onClick={() => hacer(() => ignorarObra(obra.clave, true))} className="btn-secondary">No es una obra</button>
      </div>
    </form>
  );
}
