/**
 * Casi todo el ancho de la pantalla en la web: el contenido se sale del contenedor central
 * del layout (angosto) y se centra en la ventana. En el celular se ve igual que siempre.
 */
export function AnchoCompleto({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`relative left-1/2 w-[calc(100vw-2rem)] max-w-[110rem] -translate-x-1/2 sm:w-[calc(100vw-3rem)] print:left-0 print:w-full print:translate-x-0 ${className}`}>
      {children}
    </div>
  );
}
