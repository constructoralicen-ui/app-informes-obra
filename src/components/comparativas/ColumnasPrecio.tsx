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

/** Encabezados de precio de un proveedor, con el botón para ver u ocultar el unitario. */
export function EncabezadoPrecios({ columnas: c, id, nombre }: { columnas: Columnas; id: string; nombre: string }) {
  const boton = "uppercase tracking-wide hover:text-celeste";
  if (!c.abierto(id))
    return (
      <th className="border-l border-slate-300 px-3 py-2 text-right">
        <button type="button" onClick={() => c.mostrar(id)} aria-expanded={false} aria-label={`Mostrar el precio unitario de ${nombre}`} title="Mostrar el precio unitario" className={`${boton} text-celeste`}>▸ Unitario</button>
        <span className="block">Precio total</span>
      </th>
    );
  return (
    <>
      <th className="border-l border-slate-300 px-3 py-2 text-right align-bottom">
        <button type="button" onClick={() => c.ocultar(id)} aria-expanded aria-label={`Ocultar el precio unitario de ${nombre}`} title="Ocultar el precio unitario" className={`${boton} text-celeste`}>◂ Ocultar</button>
        <span className="block">Precio unitario</span>
      </th>
      <th className="px-3 py-2 text-right align-bottom">Precio total</th>
    </>
  );
}

/** Oculta o muestra el precio unitario de todos los proveedores. */
export function BotonUnitarios({ columnas: c }: { columnas: Columnas }) {
  return (
    <button type="button" onClick={c.algunoAbierto ? c.ocultarTodos : c.mostrarTodos} className="btn-secondary">
      {c.algunoAbierto ? "Ocultar precios unitarios" : "Mostrar precios unitarios"}
    </button>
  );
}
