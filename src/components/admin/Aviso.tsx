/** Cómo salió lo que se acaba de guardar. */
export function Aviso({ ok, mensaje, className = "" }: { ok: boolean; mensaje: string; className?: string }) {
  return (
    <p
      role="status"
      className={`rounded-xl border px-3 py-2 text-sm font-semibold ${ok ? "border-emerald-700/40 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"} ${className}`}
    >
      {ok ? "✓" : "✕"} {mensaje}
    </p>
  );
}
