"use client";

import { useEffect, useState } from "react";
import { subobrasDeObra } from "@/app/acciones";

/** Subobras de la obra elegida. `opciones` es null mientras se leen; sin obra no hay ninguna. */
export function useSubobras(obraId: string | null) {
  const [leidas, setLeidas] = useState<{ obra: string; opciones: string[] | null; fallo: boolean } | null>(null);
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    if (!obraId) return;
    let vigente = true;
    subobrasDeObra(obraId).then(
      (opciones) => vigente && setLeidas({ obra: obraId, opciones, fallo: false }),
      () => vigente && setLeidas({ obra: obraId, opciones: null, fallo: true }),
    );
    return () => { vigente = false; };
  }, [obraId, intento]);
  const actual = leidas?.obra === obraId ? leidas : null;
  return {
    opciones: obraId ? (actual?.opciones ?? null) : [],
    fallo: !!obraId && !!actual?.fallo,
    reintentar: () => { setLeidas(null); setIntento((n) => n + 1); },
  };
}
export type Subobras = ReturnType<typeof useSubobras>;

/** Desplegable de SubObra. No aparece si la obra no tiene ninguna. */
export function CampoSubobra({ subobras, valor, onChange, disabled, falta }: {
  subobras: Subobras;
  valor: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  /** Se intentó generar sin elegirla. */
  falta?: boolean;
}) {
  const { opciones, fallo, reintentar } = subobras;
  if (fallo)
    return (
      <p className="text-sm text-red-600">
        No se pudieron leer las subobras. <button type="button" className="font-semibold underline" onClick={reintentar}>Reintentar</button>
      </p>
    );
  if (!opciones) return <p className="text-sm text-slate-500">Buscando las subobras de la obra...</p>;
  if (!opciones.length) return null;
  return (
    <label className="block">
      <span className="label">SubObra (obligatoria)</span>
      <select
        className={`input ${falta && !valor ? "border-red-500!" : ""}`}
        value={valor}
        required
        aria-invalid={!!falta && !valor}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      >
        <option value="">Elegí la SubObra</option>
        {opciones.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
    </label>
  );
}
