/** Cantidad de pendientes. Si no hay, no se muestra. */
export function Numero({ n }: { n: number }) {
  if (!n) return null;
  return <span className="shrink-0 rounded-full bg-coral px-2 py-0.5 text-xs font-bold text-white">{n}</span>;
}
