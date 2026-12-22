"use client";

import { useRef, useState, useTransition } from "react";
import { guardarObra, type Resultado } from "@/app/acciones";
import type { Obra } from "@/lib/tipos";
import { Aviso } from "./Aviso";

/** Crear una obra (sin `obra`) o modificar sus datos y su lista de ClickUp. Siempre avisa cómo quedó. */
export function FormObra({ obra }: { obra?: Obra }) {
  const form = useRef<HTMLFormElement>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [guardando, iniciar] = useTransition();

  // Con onSubmit (y no action) React no vacía los campos si algo no se pudo guardar
  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    setResultado(null);
    iniciar(async () => {
      try {
        const r = await guardarObra(datos);
        setResultado(r);
        if (r.ok && !obra) form.current?.reset();
      } catch {
        setResultado({ ok: false, mensaje: "No se pudo guardar. Revisá la conexión y probá de nuevo." });
      }
    });
  }

  return (
    <form ref={form} onSubmit={enviar} onChange={() => setResultado(null)} className={`grid items-end gap-3 ${obra ? "mt-3 sm:grid-cols-5" : "card sm:grid-cols-4"}`}>
      {obra && <input type="hidden" name="id" value={obra.id} />}
      <label><span className="label">Nombre</span><input name="nombre" required defaultValue={obra?.nombre} className="input" /></label>
      <label><span className="label">Dirección</span><input name="direccion" defaultValue={obra?.direccion ?? ""} className="input" /></label>
      <label><span className="label">ID lista ClickUp</span><input name="clickup_list_id" defaultValue={obra?.clickup_list_id ?? ""} className="input" placeholder="901234567" /></label>
      {obra && (
        <label>
          <span className="label">Estado</span>
          <select name="activa" defaultValue={String(obra.activa)} className="input">
            <option value="true">Activa</option>
            <option value="false">Archivada</option>
          </select>
        </label>
      )}
      <button disabled={guardando} className={obra ? "btn-secondary" : "btn-primary"}>{guardando ? "Guardando…" : obra ? "Guardar" : "+ Crear obra"}</button>
      {resultado && <Aviso {...resultado} className="col-span-full" />}
      {obra && (
        <label className="col-span-full">
          <span className="label">Indicaciones para la IA solo de esta obra (opcional)</span>
          <textarea name="indicaciones_ia" defaultValue={obra.indicaciones_ia ?? ""} className="input min-h-20 text-xs"
            placeholder="Ej.: en esta obra la Torre A es la SubObra 'Edificio Norte'; el proveedor de pintura es Pinturerías Rex" />
        </label>
      )}
    </form>
  );
}
