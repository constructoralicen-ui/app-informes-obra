"use client";

import { useState, useTransition } from "react";
import { Aviso } from "@/components/admin/Aviso";
import type { Resultado } from "../acciones";

export const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const miles = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });
export const pct = (n: number | null | undefined, dec = 1) =>
  n == null ? "—" : `${(n * 100).toLocaleString("es-AR", { minimumFractionDigits: dec, maximumFractionDigits: 2 })} %`;

/** "1.250.000", "1250000", "1.250.000,50" o "2.5": el punto separa miles salvo que quede claro que es decimal. */
export function leerImporte(s: string): number | null {
  let t = s.replace(/[\s$%]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Número con separador de miles; con `moneda`, lleva el símbolo $. Avisa el valor al salir del campo o con Enter; si no es un número, vuelve al anterior. */
export function CampoImporte({
  valor, onCambio, moneda = false, className = "input px-2 py-1.5 text-right", ...resto
}: { valor: number | null; onCambio: (n: number | null) => void; moneda?: boolean } & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  const [texto, setTexto] = useState<string | null>(null);
  return (
    <input
      {...resto}
      inputMode="decimal"
      autoComplete="off"
      className={className}
      value={texto ?? (valor == null ? "" : moneda ? pesos(valor) : miles(valor))}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setTexto(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
      onBlur={() => {
        const n = leerImporte(texto ?? "");
        if (texto != null && (n != null || !texto.trim()) && n !== valor) onCambio(n);
        setTexto(null);
      }}
    />
  );
}

/** Corre una acción del servidor y guarda cómo salió, para mostrarlo con <Salida>. */
export function useAccion() {
  const [ocupado, iniciar] = useTransition();
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const correr = (f: () => Promise<Resultado>, alSalirBien?: () => void) =>
    iniciar(async () => {
      setResultado(null);
      const r = await f().catch(() => ({ ok: false, mensaje: "No se pudo conectar. Probá de nuevo." }));
      setResultado(r);
      if (r.ok) alSalirBien?.();
    });
  return { ocupado, resultado, setResultado, correr };
}

export function Salida({ r }: { r: Resultado | null }) {
  if (!r?.mensaje && !r?.avisos?.length) return null;
  return (
    <div className="space-y-2">
      {r.mensaje && <Aviso ok={r.ok} mensaje={r.mensaje} />}
      {!!r.avisos?.length && (
        <ul className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          {r.avisos.map((a, i) => <li key={i}>{a}</li>)}
        </ul>
      )}
    </div>
  );
}

export const TH = "whitespace-nowrap px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-slate-500 first:text-left";
export const TD = "whitespace-nowrap px-3 py-1.5 text-right tabular-nums first:text-left";
