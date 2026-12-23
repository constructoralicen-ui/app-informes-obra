import { crearComparativa } from "@/app/comparativas/acciones";

/** Formulario para empezar una comparativa. Dentro de una obra, la obra ya viene elegida. */
export function NuevaComparativa({ obras, obraId }: { obras?: { id: string; nombre: string }[]; obraId?: string }) {
  return (
    <form action={crearComparativa} className={`card grid gap-3 sm:items-end ${obraId ? "sm:grid-cols-[1fr_auto]" : "sm:grid-cols-[1fr_1fr_auto]"}`}>
      <h2 className="text-lg font-semibold sm:col-span-full">Nueva comparativa</h2>
      {obraId ? (
        <input type="hidden" name="obra" value={obraId} />
      ) : (
        <div>
          <label className="label" htmlFor="obra">Obra</label>
          <select id="obra" name="obra" defaultValue="" className="input">
            <option value="">Sin obra (se puede elegir después)</option>
            {obras?.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </select>
        </div>
      )}
      <div>
        <label className="label" htmlFor="nombre">Qué se compara</label>
        <input id="nombre" name="nombre" required className="input" placeholder="Ej. Pintura de frente" />
      </div>
      <button className="btn-primary">+ Armar comparativa</button>
    </form>
  );
}
