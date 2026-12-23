import type { CampoFicha } from "@/lib/fichas";

const TIPO_INPUT: Record<string, string> = { email: "email", phone: "tel", date: "date", number: "number", currency: "number" };
const esLargo = (c: CampoFicha) => c.tipo === "text" || c.tipo === "text_area" || c.tipo === "labels";

/** Un control por cada campo de ClickUp que se puede editar. Va dentro de un form: se lee con valoresDe. Con `obligatorios`, el navegador no deja enviarlo incompleto. */
export function CamposFicha({ campos, valores = {}, obligatorios = false }: { campos: CampoFicha[]; valores?: Record<string, string>; obligatorios?: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {campos.filter((c) => c.editable).map((c) => {
        const valor = valores[c.id] ?? "";
        const comun = { id: c.id, name: c.id, className: "input", required: obligatorios };
        if (c.tipo === "labels")
          return (
            <fieldset key={c.id} className="sm:col-span-2">
              <legend className="label">{c.nombre}</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                {c.opciones.map((o) => (
                  <label key={o.id} className="flex items-center gap-2">
                    <input type="checkbox" name={c.id} value={o.id} defaultChecked={valor.split(",").includes(o.id)} className="accent-coral" />
                    {o.nombre}
                  </label>
                ))}
              </div>
            </fieldset>
          );
        if (c.tipo === "checkbox" && !obligatorios)
          return (
            <label key={c.id} className="flex items-center gap-2 self-end py-2 text-sm">
              <input type="checkbox" name={c.id} value="true" defaultChecked={valor === "true"} className="accent-coral" />
              {c.nombre}
            </label>
          );
        return (
          <div key={c.id} className={esLargo(c) ? "sm:col-span-2" : ""}>
            <label className="label" htmlFor={c.id}>{c.nombre}</label>
            {c.tipo === "checkbox" ? (
              // Obligatorio: hay que decir sí o no
              <select {...comun} defaultValue={valor}>
                <option value="">—</option>
                <option value="true">Sí</option>
                <option value="false">No</option>
              </select>
            ) : c.tipo === "drop_down" ? (
              <select {...comun} defaultValue={valor}>
                <option value="">—</option>
                {c.opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
              </select>
            ) : esLargo(c) ? (
              <textarea {...comun} rows={2} defaultValue={valor} />
            ) : (
              <input {...comun} type={TIPO_INPUT[c.tipo] ?? "text"} step="any" inputMode={c.tipo === "url" ? "url" : undefined} defaultValue={valor} />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Lo escrito en el formulario, por id de campo. */
export const valoresDe = (campos: CampoFicha[], datos: FormData): Record<string, string> =>
  Object.fromEntries(campos.filter((c) => c.editable).map((c) => [c.id, datos.getAll(c.id).join(",").replace(/\r\n/g, "\n").trim()]));
