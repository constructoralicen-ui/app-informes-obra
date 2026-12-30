/** Elegir la opción del desplegable Obra de ClickUp que se carga en las tareas de una obra. */
export function CampoOpcion({ opciones, valor, cambiar, obra }: { opciones: string[]; valor: string; cambiar: (opcion: string) => void; obra: string }) {
  return (
    <label className="min-w-0">
      <span className="label">En las tareas, Obra es</span>
      <select value={valor} onChange={(e) => cambiar(e.target.value)} className="input" aria-label={`Opción del desplegable Obra para ${obra}`}>
        <option value="" disabled>Elegí la opción</option>
        {(valor && !opciones.includes(valor) ? [valor, ...opciones] : opciones).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
}
