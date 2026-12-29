"use client";

import { useState, useTransition } from "react";
import { Aviso } from "@/components/admin/Aviso";
import type { Resultado } from "../acciones";

// Un solo formateador para todas las celdas: crear uno por importe hace lenta la planilla
const enPesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const conMiles = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
export const pesos = (n: number) => enPesos.format(n);
export const miles = (n: number) => conMiles.format(n);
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

/** Lo que se va escribiendo, con los puntos de los miles ya puestos: hasta dos decimales y el signo si es negativo. */
export function alEscribir(s: string, moneda: boolean) {
  const [enteros, ...resto] = s.replace(/[^\d,]/g, "").split(",");
  const negativo = /^[^\d,]*[-−]/.test(s) ? "-" : "";
  if (!enteros && !resto.length) return negativo;
  const n = enteros.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+$)/g, ".") || "0";
  return `${negativo}${moneda ? "$ " : ""}${n}${resto.length ? `,${resto.join("").slice(0, 2)}` : ""}`;
}
const importan = (s: string) => s.replace(/[^\d,-]/g, "").length;

/**
 * Número con separador de miles desde que se escribe; con `moneda`, lleva el símbolo $. Avisa el valor al salir del campo o con
 * Enter. El punto lo pone solo: si se tipea, en los importes se ignora y en el resto (porcentajes, cantidades, km) es la coma.
 */
export function CampoImporte({
  valor, onCambio, moneda = false, className = "input px-2 py-1.5 text-right", ...resto
}: { valor: number | null; onCambio: (n: number | null) => void; moneda?: boolean } & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  const [texto, setTexto] = useState<string | null>(null);

  function escribir(e: React.ChangeEvent<HTMLInputElement>) {
    const campo = e.target;
    const { inputType, data } = e.nativeEvent as InputEvent;
    const previo = texto ?? (valor == null ? "" : moneda ? pesos(valor) : miles(valor));
    let crudo = campo.value;
    let hasta = campo.selectionStart ?? crudo.length;
    if (inputType === "insertFromPaste" || inputType === "insertFromDrop") {
      const n = leerImporte(crudo);
      if (n != null) { crudo = miles(n); hasta = crudo.length; }
    } else if (data === "." && !moneda && !previo.includes(",")) crudo = `${crudo.slice(0, hasta - 1)},${crudo.slice(hasta)}`;
    const nuevo = alEscribir(crudo, moneda);
    // El cursor queda detrás de los mismos dígitos que tenía a la izquierda, aunque se corran los puntos
    let faltan = importan(crudo.slice(0, hasta));
    let lugar = 0;
    while (lugar < nuevo.length && faltan > 0) if (importan(nuevo[lugar++])) faltan--;
    if (inputType === "deleteContentForward" && nuevo === previo) lugar++;
    if (moneda && nuevo) lugar = Math.max(lugar, nuevo.indexOf(" ") + 1);
    campo.value = nuevo;
    campo.setSelectionRange(lugar, lugar);
    setTexto(nuevo);
  }
  return (
    <input
      {...resto}
      inputMode="decimal"
      autoComplete="off"
      className={className}
      value={texto ?? (valor == null ? "" : moneda ? pesos(valor) : miles(valor))}
      onFocus={(e) => e.target.select()}
      onChange={escribir}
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
