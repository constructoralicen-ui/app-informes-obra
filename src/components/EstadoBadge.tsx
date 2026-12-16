const ESTILOS: Record<string, string> = {
  borrador: "bg-slate-100 text-slate-600",
  procesando: "bg-amber-100 text-amber-700",
  listo: "bg-emerald-100 text-emerald-700",
  error: "bg-red-100 text-red-700",
};

export function EstadoBadge({ estado }: { estado: string }) {
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${ESTILOS[estado] ?? ""}`}>
      {estado}
    </span>
  );
}
