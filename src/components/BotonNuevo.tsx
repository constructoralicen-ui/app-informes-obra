/** Botón "+ Nuevo…" de arriba de todo: abre el formulario para elegir la obra (o ninguna) y empezar. */
export function BotonNuevo({ texto, children }: { texto: string; children: React.ReactNode }) {
  return (
    <details className="space-y-3">
      <summary className="btn-primary w-full cursor-pointer list-none py-3 text-base sm:w-auto sm:px-8 [&::-webkit-details-marker]:hidden">+ {texto}</summary>
      {children}
    </details>
  );
}
