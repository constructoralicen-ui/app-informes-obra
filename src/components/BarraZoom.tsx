const MINIMO = 0.3;
const MAXIMO = 1.3;

/** El zoom que hace falta para que algo entre, sin agrandarlo ni pasarse del mínimo. */
export const zoomJusto = (justo: number) => Math.max(MINIMO, Math.floor(Math.min(justo, 1) * 100) / 100);

/** Barra para achicar o agrandar una planilla (`zoom` va en el style de la tabla). */
export function BarraZoom({ zoom, onCambio, verEntera }: { zoom: number; onCambio: (zoom: number) => void; verEntera: () => void }) {
  return (
    <>
      <label className="flex items-center gap-2">Zoom de la tabla <input type="range" min={MINIMO * 100} max={MAXIMO * 100} step={5} value={Math.round(zoom * 100)} onChange={(e) => onCambio(Number(e.target.value) / 100)} /></label>
      <span className="w-12 tabular-nums">{Math.round(zoom * 100)} %</span>
      <button type="button" className="btn-secondary px-3 py-1" onClick={verEntera}>Ver entera</button>
      <button type="button" className="btn-secondary px-3 py-1" disabled={zoom === 1} onClick={() => onCambio(1)}>100 %</button>
    </>
  );
}
