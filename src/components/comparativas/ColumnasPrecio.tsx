import { BarraZoom } from "@/components/BarraZoom";
import type { useColumnas } from "./useColumnas";

type Columnas = ReturnType<typeof useColumnas>[0];

/** Anchos de las columnas. Sin el precio unitario, el proveedor ocupa solo la del total. */
export function AnchosColumnas({ columnas: c, fijas, proveedores }: { columnas: Columnas; fijas: number[]; proveedores: string[] }) {
  return (
    <colgroup>
      <col style={{ width: c.anchoTarea }} />
      {fijas.map((ancho, i) => <col key={i} style={{ width: ancho }} />)}
      {proveedores.map((id) => [
        c.abierto(id) && <col key={`${id}u`} style={{ width: c.anchoUnitario }} />,
        <col key={`${id}t`} style={{ width: c.anchoTotal }} />,
      ])}
    </colgroup>
  );
}

/** Botón de cada proveedor, arriba de sus precios, para ver u ocultar el unitario. */
export function BotonUnitario({ columnas: c, id, nombre }: { columnas: Columnas; id: string; nombre: string }) {
  const abierto = c.abierto(id);
  return (
    <button
      type="button"
      onClick={() => (abierto ? c.ocultar(id) : c.mostrar(id))}
      aria-expanded={abierto}
      aria-label={`${abierto ? "Ocultar" : "Ver"} el precio unitario de ${nombre}`}
      className={`w-full whitespace-nowrap rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${abierto ? "border-slate-300 text-slate-600 hover:bg-slate-200" : "border-celeste/60 bg-celeste/10 text-celeste hover:bg-celeste/20"}`}
    >
      {abierto ? "Ocultar unitario" : "+ Ver unitario"}
    </button>
  );
}

/** Encabezados de precio de un proveedor. */
export function EncabezadoPrecios({ columnas: c, id }: { columnas: Columnas; id: string }) {
  const abierto = c.abierto(id);
  return (
    <>
      {abierto && <th className="border-l-2 border-slate-400/70 px-3 py-2 text-right">P. unitario s/IVA</th>}
      <th className={`px-3 py-2 text-right ${abierto ? "border-l border-slate-300" : "border-l-2 border-slate-400/70"}`}>Total s/IVA</th>
    </>
  );
}

/** Oculta o muestra el precio unitario de todos los proveedores. */
export function BotonUnitarios({ columnas: c }: { columnas: Columnas }) {
  return (
    <span className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={c.algunoAbierto ? c.ocultarTodos : c.mostrarTodos} className="btn-secondary">
        {c.algunoAbierto ? "Ocultar todos los unitarios" : c.entranTodos ? "Ver todos los unitarios" : "Ver unitarios"}
      </button>
      {!c.entranTodos && <span className="text-xs text-slate-500">No entran todos los unitarios: al ver uno se oculta otro. Achicá el zoom para ver más.</span>}
    </span>
  );
}

/** Barra de zoom de la tabla. */
export function ZoomTabla({ columnas: c }: { columnas: Columnas }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
      <BarraZoom zoom={c.zoom} onCambio={c.setZoom} verEntera={c.verEntera} />
    </div>
  );
}

/** Flecha que contrae o expande las filas de IVA a tiempo para inicio. */
export function BotonCondiciones({ abiertas, onCambio }: { abiertas: boolean; onCambio: (abiertas: boolean) => void }) {
  return (
    <button type="button" onClick={() => onCambio(!abiertas)} aria-expanded={abiertas} className="flex w-full items-center gap-2 px-3 py-2.5 text-left font-semibold hover:text-celeste">
      <span aria-hidden className={`text-xs transition-transform ${abiertas ? "" : "-rotate-90"}`}>▾</span>
      <span>IVA Y CONDICIONES{!abiertas && <span className="block text-xs font-normal text-slate-500">Factura, anticipo, forma de pago y tiempos</span>}</span>
    </button>
  );
}
