/**
 * Presupuestos usa casi todo el ancho de la pantalla en la web (el resto de la app queda angosto):
 * el contenido se sale del contenedor central y se centra en la ventana.
 */
export default function PresupuestosLayout({ children }: LayoutProps<"/presupuestos">) {
  return <div className="relative left-1/2 w-[calc(100vw-2rem)] max-w-[110rem] -translate-x-1/2 sm:w-[calc(100vw-3rem)]">{children}</div>;
}
