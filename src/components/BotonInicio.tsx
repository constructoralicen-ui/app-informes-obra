import Link from "next/link";

/** Botón para volver al inicio, igual en todas las páginas a las que se llega desde ahí. */
export const BotonInicio = () => <Link href="/" className="no-print btn-secondary px-3 py-1.5 text-xs">← Inicio</Link>;
