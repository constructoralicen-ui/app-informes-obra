"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { asignarObraInforme } from "@/app/acciones";
import { CampoSubobra, useSubobras } from "@/components/CampoSubobra";

/** Para un informe o parte cargado sin obra: elegirla después. */
export function AsignarObra(props: { informeId: string; obras: { id: string; nombre: string }[]; semanal: boolean; esperando: boolean }) {
  const router = useRouter();
  const [obra, setObra] = useState("");
  const [subobra, setSubobra] = useState("");
  const subobras = useSubobras(obra || null);
  const falta = !subobras.opciones || (subobras.opciones.length > 0 && !subobra);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, start] = useTransition();
  function guardar() {
    const nombre = props.obras.find((o) => o.id === obra)?.nombre;
    const aClickUp = props.semanal ? "" : " Se asigna a toda la visita y sus tareas se mandan a ClickUp, si la obra tiene lista.";
    if (!confirm(`¿Asignar a "${nombre}"?${aClickUp} Después no se puede cambiar.`)) return;
    setError(null);
    start(async () => {
      const r = await asignarObraInforme(props.informeId, obra, subobra || null).catch(() => ({ ok: false, mensaje: "No se pudo guardar. Revisá la conexión y probá de nuevo." }));
      if (r.ok) router.refresh();
      else setError(r.mensaje);
    });
  }
  return (
    <div className="card no-print space-y-2 border-amber-200 bg-amber-50">
      <label className="block font-semibold text-amber-800" htmlFor="asignar-obra">Está sin obra</label>
      <div className="flex flex-wrap gap-2">
        <select id="asignar-obra" value={obra} onChange={(e) => { setObra(e.target.value); setSubobra(""); }} disabled={ocupado || props.esperando} className="input min-w-0 flex-1 basis-60">
          <option value="" disabled>Elegí la obra</option>
          {props.obras.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
        </select>
        <button className="btn-primary" onClick={guardar} disabled={!obra || falta || ocupado || props.esperando}>{ocupado ? "Guardando..." : "Asignar obra"}</button>
      </div>
      {obra && <CampoSubobra subobras={subobras} valor={subobra} onChange={setSubobra} disabled={ocupado || props.esperando} />}
      {obra && !!subobras.opciones?.length && <p className="text-xs text-slate-500">Se pone en todas las tareas de esta carga. Después se puede cambiar en cada una.</p>}
      <p className="text-sm text-amber-800">
        {props.esperando
          ? "Vas a poder elegirla cuando la IA termine."
          : `Mientras tanto ${props.semanal ? "lo ven solo quien lo cargó y los administradores, y sus fotos no se guardan en Google" : "lo ven solo quien lo cargó y los administradores, y no se manda a ClickUp ni se guardan sus fotos en Google"}.`}
      </p>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
