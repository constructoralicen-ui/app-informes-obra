"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CompartirPdf } from "@/components/CompartirPdf";

export function AccionesInforme(props: {
  informeId: string;
  estado: string;
  puedeEditar: boolean;
  sinObra?: boolean;
  tieneLista: boolean;
  pendientes: number;
  clickupUrl: string | null;
  drive?: React.ReactNode;
  eliminar?: React.ReactNode;
  semanal?: boolean;
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);

  async function llamar(ruta: "procesar" | "clickup") {
    setOcupado(ruta);
    setMensaje(null);
    const res = await fetch(`/api/informes/${props.informeId}/${ruta}`, { method: "POST" });
    const j = await res.json().catch(() => ({}));
    setOcupado(null);
    if (ruta === "clickup") {
      setMensaje({
        ok: res.ok && !(j.errores?.length),
        texto: res.ok
          ? `${j.enviadas} tareas enviadas a ClickUp${j.fotos ? `, con ${j.fotos} fotos adjuntadas` : ""}.` +
            (j.errores?.length ? " Errores: " + j.errores.join(" | ") : "") +
            (j.avisos?.length ? " Avisos: " + j.avisos.join(" | ") : "") +
            (j.campos ? ` Campos de la lista: ${j.campos.length ? j.campos.join(", ") : "ninguno"}.` : "")
          : j.error ?? "No se pudo enviar a ClickUp",
      });
    } else if (!res.ok) {
      setMensaje({ ok: false, texto: j.error ?? "Error al procesar" });
    }
    router.refresh();
  }

  return (
    <div className="no-print space-y-2">
      <div className="flex flex-wrap gap-2">
        {props.puedeEditar && !props.semanal && (
          <button
            className="btn-primary"
            disabled={!!ocupado || !props.pendientes || !props.tieneLista}
            onClick={() => llamar("clickup")}
            title={props.sinObra ? "Primero elegí la obra" : !props.tieneLista ? "La obra no tiene lista de ClickUp configurada" : undefined}
          >
            {ocupado === "clickup" ? "Enviando..." : `Enviar ${props.pendientes} tareas a ClickUp`}
          </button>
        )}
        {props.clickupUrl && (
          <a href={props.clickupUrl} target="_blank" className="btn-secondary">Ver en ClickUp ↗</a>
        )}
        <CompartirPdf informeId={props.informeId} conFotos={props.semanal} />
        {props.drive}
        {props.puedeEditar && (
          <button className="btn-secondary" disabled={!!ocupado} onClick={() => llamar("procesar")}>
            {ocupado === "procesar" ? "Procesando (puede tardar)..." : props.estado === "listo" ? "Regenerar con IA" : "Procesar con IA"}
          </button>
        )}
        {props.eliminar}
      </div>
      {!props.sinObra && !props.tieneLista && props.puedeEditar && !props.semanal && (
        <p className="text-xs text-slate-500">Para enviar a ClickUp, el administrador tiene que cargar el ID de lista de esta obra.</p>
      )}
      {mensaje && (
        <p className={`rounded-xl p-3 text-sm ${mensaje.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
          {mensaje.texto}
        </p>
      )}
    </div>
  );
}
