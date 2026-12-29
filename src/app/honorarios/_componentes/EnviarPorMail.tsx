"use client";

import { useState } from "react";
import { enviarDocumento } from "../acciones";
import { Salida, useAccion } from "./campos";

/** Botón y formulario para mandar un archivo adjunto por mail. */
export function EnviarPorMail({ id, nombre, listo }: { id: string; nombre: string; listo: boolean }) {
  const titulo = nombre.replace(/\.(pdf|xlsx)$/, "");
  const { ocupado, resultado, setResultado, correr } = useAccion();
  const [abierto, setAbierto] = useState(false);
  const [d, setD] = useState({ para: "", asunto: titulo, mensaje: `Hola,\n\nTe adjunto ${titulo}.\n\nSaludos` });
  return (
    <>
      <button type="button" aria-expanded={abierto} className="btn-secondary px-3 py-1" onClick={() => { setAbierto(!abierto); setResultado(null); }}>✉ Enviar por mail</button>
      {abierto && !listo && (
        <p className="order-last w-full rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">Falta conectar la casilla que manda los mails: hay que cargar MAIL_USUARIO y MAIL_CLAVE en Vercel y volver a publicar.</p>
      )}
      {abierto && listo && (
        <form className="order-last w-full space-y-3 rounded-xl border border-slate-200 p-4" onSubmit={(e) => { e.preventDefault(); correr(() => enviarDocumento(id, d)); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label><span className="label">Para (varios, separados por coma)</span><input className="input" required autoFocus value={d.para} onChange={(e) => setD({ ...d, para: e.target.value })} /></label>
            <label><span className="label">Asunto</span><input className="input" value={d.asunto} onChange={(e) => setD({ ...d, asunto: e.target.value })} /></label>
          </div>
          <label className="block"><span className="label">Mensaje</span><textarea className="input" rows={5} value={d.mensaje} onChange={(e) => setD({ ...d, mensaje: e.target.value })} /></label>
          <p className="break-words text-slate-500">Va adjunto: {nombre}</p>
          <button className="btn-primary" disabled={ocupado}>{ocupado ? "Enviando…" : "Enviar"}</button>
          <Salida r={resultado} />
        </form>
      )}
    </>
  );
}
