"use client";

import { useId, useState } from "react";

const leerNumero = (s: string) => {
  let t = s.replace(/\s/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
const mostrarNumero = (n: number | null) => (n == null ? "" : n.toLocaleString("es-AR", { useGrouping: false, maximumFractionDigits: 3 }));

/** Enter confirma el valor y sale del campo. */
const salirConEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  e.currentTarget.blur();
};

/** Campo numérico que acepta coma decimal, avisa el valor al escribir y lo deja fijo al salir o con Enter. */
export function CampoNumero({
  valor,
  onCambio,
  className = "input px-2 py-1.5 text-right",
  ...resto
}: { valor: number | null; onCambio: (n: number | null) => void } & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  const [texto, setTexto] = useState(mostrarNumero(valor));
  const [anterior, setAnterior] = useState(valor);
  if (valor !== anterior) {
    setAnterior(valor);
    if (leerNumero(texto) !== valor) setTexto(mostrarNumero(valor));
  }
  return (
    <input
      placeholder="0"
      {...resto}
      value={texto}
      inputMode="decimal"
      onChange={(e) => {
        setTexto(e.target.value);
        onCambio(leerNumero(e.target.value));
      }}
      onKeyDown={salirConEnter}
      onBlur={() => setTexto(mostrarNumero(leerNumero(texto)))}
      className={className}
    />
  );
}

/** Ubicación con sugerencias: las que ya se escribieron en otras tareas del mismo presupuesto. */
export function CampoUbicacion({
  valor,
  onCambio,
  sugerencias,
  ...resto
}: { valor: string; onCambio: (v: string) => void; sugerencias: () => string[] } & Omit<React.ComponentProps<"input">, "value" | "onChange" | "list">) {
  const id = useId();
  const [lista, setLista] = useState<string[]>([]);
  return (
    <>
      <input
        {...resto}
        value={valor}
        list={id}
        autoComplete="off"
        onFocus={() => setLista(sugerencias())}
        onChange={(e) => onCambio(e.target.value)}
        onKeyDown={salirConEnter}
      />
      <datalist id={id}>{lista.map((u) => <option key={u} value={u} />)}</datalist>
    </>
  );
}
