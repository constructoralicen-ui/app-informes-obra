/** Qué archivo va en esta pantalla: cómo reconocerlo, qué actualiza y cuándo se subió por última vez. */
export function ArchivoEsperado({ resumen, contiene, actualiza, ultima, modelos }: {
  resumen: string;
  contiene: { nombre: string; detalle: string }[];
  actualiza: string;
  ultima?: string | null;
  /** Descargas con los datos actuales, en el mismo formato que se importa. */
  modelos?: { href: string; texto: string }[];
}) {
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="min-w-0 flex-1 basis-72 text-sm text-slate-600">{resumen}</p>
        {modelos && (
          <div className="flex flex-wrap gap-2">
            {modelos.map((m) => <a key={m.href} href={m.href} className="btn-secondary">⬇ {m.texto}</a>)}
          </div>
        )}
      </div>
      <div className="grid gap-4 text-sm lg:grid-cols-2">
        <div>
          <p className="label">Cómo reconocer el archivo</p>
          <ul className="space-y-1 text-slate-700">
            {contiene.map((c) => <li key={c.nombre}><b>{c.nombre}</b>: {c.detalle}</li>)}
          </ul>
        </div>
        <div className="space-y-3">
          <div>
            <p className="label">Qué actualiza en la app</p>
            <p className="text-slate-700">{actualiza}</p>
          </div>
          {ultima !== undefined && (
            <div>
              <p className="label">Última importación</p>
              <p className="text-slate-700">{ultima ?? "Todavía no se importó"}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
