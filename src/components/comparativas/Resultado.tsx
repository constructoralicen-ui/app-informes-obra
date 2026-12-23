import { Aviso } from "@/components/admin/Aviso";

/** Cómo salió una acción sobre la comparativa, con los avisos que dejó. */
export function Resultado({ ok, mensaje, avisos }: { ok: boolean; mensaje: string; avisos: string[] }) {
  return (
    <div className="space-y-2">
      <Aviso ok={ok} mensaje={mensaje} />
      {avisos.length > 0 && (
        <ul className="list-disc space-y-1 rounded-xl border border-amber-200 bg-amber-50 py-2 pl-8 pr-3 text-sm text-amber-800">
          {avisos.map((a, i) => <li key={i}>{a}</li>)}
        </ul>
      )}
    </div>
  );
}
