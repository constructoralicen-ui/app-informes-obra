import { AnchoCompleto } from "@/components/AnchoCompleto";

/** Se muestra al instante mientras carga cada pantalla. */
export default function Cargando() {
  return (
    <AnchoCompleto className="space-y-4">
      <span role="status" className="sr-only">Cargando</span>
      <div className="h-8 w-2/3 animate-pulse rounded-lg bg-slate-200" />
      <div className="h-24 animate-pulse rounded-2xl bg-slate-200" />
      <div className="h-24 animate-pulse rounded-2xl bg-slate-200" />
      <div className="h-24 animate-pulse rounded-2xl bg-slate-200" />
    </AnchoCompleto>
  );
}
