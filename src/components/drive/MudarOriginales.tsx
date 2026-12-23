"use client";

import { useState } from "react";
import { mudarOriginales } from "@/app/configuracion/google-drive/acciones";

const peso = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1).replace(".", ",")} GB` : `${Math.max(1, Math.round(b / 1024 ** 2))} MB`);

/** Muda a Google los originales que siguen en Supabase, después de confirmar cuántos son. */
export function MudarOriginales({ fotos, audios, bytes }: { fotos: number; audios: number; bytes: number }) {
  const [avance, setAvance] = useState<{ hechos: number; quedan: number; errores: string[]; fin: boolean } | null>(null);
  const total = fotos + audios;
  const andando = !!avance && !avance.fin;
  const detalle = [fotos && `${fotos} ${fotos === 1 ? "foto" : "fotos"}`, audios && `${audios} ${audios === 1 ? "audio" : "audios"}`].filter(Boolean).join(" y ");

  async function mudar() {
    if (
      !confirm(
        `Se van a mudar ${detalle} (${peso(bytes)}) a tu cuenta de Google.\n\nCada original se borra de Supabase después de comprobar que llegó bien, y eso no se puede deshacer. De cada foto queda una copia chica en la app.\n\n¿Empezar?`,
      )
    )
      return;
    const desde = new Date().toISOString();
    let hechos = 0;
    let errores: string[] = [];
    setAvance({ hechos, quedan: total, errores, fin: false });
    try {
      for (;;) {
        const r = await mudarOriginales(desde);
        hechos += r.hechos;
        errores = [...errores, ...r.errores];
        // Si una tanda entera falla, el problema es general: no tiene sentido seguir
        const fin = !r.quedan || !r.hechos;
        setAvance({ hechos, quedan: r.quedan, errores, fin });
        if (fin) return;
      }
    } catch {
      setAvance({ hechos, quedan: 0, errores: [...errores, "Se cortó la conexión. Volvé a tocar el botón para seguir."], fin: true });
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" className="btn-primary" disabled={andando || !total} onClick={mudar}>
        {andando ? "Mudando…" : total ? `Mudar a Google ${detalle} (${peso(bytes)})` : "No queda nada para mudar"}
      </button>
      {avance && (
        <p className="text-sm text-slate-600" role="status">
          {avance.hechos === 1 ? "1 mudado" : `${avance.hechos} mudados`}
          {avance.quedan ? `, ${avance.quedan === 1 ? "falta 1" : `faltan ${avance.quedan}`}` : ""}
          {avance.errores.length ? `, ${avance.errores.length} con error (siguen en Supabase)` : ""}.
          {andando && " Podés cerrar esta página: después seguís con el mismo botón."}
        </p>
      )}
      {avance?.fin && avance.errores.length > 0 && (
        <ul className="list-disc rounded-xl bg-red-50 py-2 pl-7 pr-3 text-sm text-red-700">
          {[...new Set(avance.errores)].slice(0, 5).map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
    </div>
  );
}
