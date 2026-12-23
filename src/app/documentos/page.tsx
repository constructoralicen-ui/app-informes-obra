import Link from "next/link";
import { requerirAdmin } from "@/lib/auth";
import { caminoDesde, leerConexion, tokenDe } from "@/lib/drive/conexion";
import { listarCarpeta, MIME_CARPETA, type ArchivoDrive } from "@/lib/drive/google";
import { NOMBRE_TIPO, type TipoDocumento } from "@/lib/drive/tipos";
import { fechaHora } from "@/lib/titulos";

const icono = (m: string) =>
  m === MIME_CARPETA ? "📁" : m === "application/pdf" ? "📕" : m.startsWith("image/") ? "🖼️" : /sheet|excel/.test(m) ? "📗" : "📄";
const peso = (b?: string) => (!b ? "" : Number(b) < 1e6 ? `${Math.max(1, Math.round(Number(b) / 1e3))} KB` : `${(Number(b) / 1e6).toFixed(1).replace(".", ",")} MB`);

/** Documentos: las carpetas de Google Drive elegidas, tal como están ahora en Drive. Solo administradores. */
export default async function DrivePage({ searchParams }: PageProps<"/documentos">) {
  await requerirAdmin();
  const [q, c] = await Promise.all([searchParams, leerConexion()]);
  const tipos = (Object.keys(NOMBRE_TIPO) as TipoDocumento[]).filter((t) => c?.carpetas[t]);
  const encabezado = (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <h1 className="text-2xl font-bold">Documentos</h1>
      <Link href="/configuracion/google-drive" className="text-sm text-slate-500 hover:text-slate-800">Configurar</Link>
    </div>
  );
  if (!c?.refresh_token || !tipos.length)
    return (
      <div className="space-y-4">
        {encabezado}
        <div className="card text-slate-600">
          Todavía no hay carpetas para ver. <Link href="/configuracion/google-drive" className="font-semibold text-celeste hover:underline">Conectá tu cuenta y elegilas</Link>.
        </div>
      </div>
    );

  const tipo = tipos.find((t) => t === q.ver) ?? tipos[0];
  const raiz = c.carpetas[tipo]!;
  const pedida = typeof q.carpeta === "string" ? q.carpeta : raiz.id;
  let camino: ArchivoDrive[] | null = null;
  let archivos: ArchivoDrive[] = [];
  let error: string | null = null;
  try {
    const token = await tokenDe(c);
    camino = await caminoDesde(token, raiz.id, pedida);
    if (camino) archivos = await listarCarpeta(token, pedida);
    else error = "Esa carpeta ya no está en Drive.";
  } catch (e) {
    error = e instanceof Error ? e.message : "No se pudo leer Google Drive.";
  }
  const direccion = (id?: string) => `/documentos?ver=${tipo}${id && id !== raiz.id ? `&carpeta=${id}` : ""}`;

  return (
    <div className="space-y-4">
      {encabezado}
      <div className="flex gap-2 overflow-x-auto border-b border-slate-200">
        {tipos.map((t) => (
          <Link key={t} href={`/documentos?ver=${t}`} className={`-mb-px whitespace-nowrap border-b-4 px-4 py-2 text-sm font-semibold ${t === tipo ? "border-celeste text-celeste" : "border-transparent text-slate-500"}`}>
            {NOMBRE_TIPO[t]}
          </Link>
        ))}
      </div>
      {camino && (
        <nav className="flex flex-wrap items-center gap-1 text-sm">
          {camino.map((x, i) => (
            <span key={x.id} className="flex items-center gap-1">
              {i > 0 && <span className="text-slate-400">›</span>}
              {i < camino.length - 1 ? <Link href={direccion(x.id)} className="text-celeste hover:underline">{x.name}</Link> : <b>{x.name}</b>}
            </span>
          ))}
          {camino.at(-1)?.webViewLink && (
            <a href={camino.at(-1)!.webViewLink} target="_blank" rel="noreferrer" className="ml-auto text-slate-500 hover:text-slate-800">Abrir la carpeta en Drive ↗</a>
          )}
        </nav>
      )}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {camino && !archivos.length && !error && <div className="card text-slate-600">Esta carpeta está vacía.</div>}
      <div className="space-y-2">
        {archivos.map((a) => {
          const carpeta = a.mimeType === MIME_CARPETA;
          const deGoogle = !carpeta && a.mimeType.startsWith("application/vnd.google-apps.");
          const cuerpo = (
            <span className="flex min-w-0 items-center gap-3">
              <span className="text-xl">{icono(a.mimeType)}</span>
              <span className="min-w-0">
                <span className="block break-words font-semibold">{a.name}</span>
                {!carpeta && <span className="text-xs text-slate-500">{[a.modifiedTime && fechaHora(a.modifiedTime), peso(a.size)].filter(Boolean).join(" · ")}</span>}
              </span>
            </span>
          );
          return (
            <div key={a.id} className="card flex flex-wrap items-center gap-3 py-3 hover:border-celeste">
              {carpeta ? (
                <Link href={direccion(a.id)} className="min-w-0 flex-1">{cuerpo}</Link>
              ) : deGoogle ? (
                <a href={a.webViewLink} target="_blank" rel="noreferrer" className="min-w-0 flex-1">{cuerpo}</a>
              ) : (
                <a href={`/api/drive/archivo/${a.id}`} target="_blank" className="min-w-0 flex-1">{cuerpo}</a>
              )}
              {!carpeta && a.webViewLink && <a href={a.webViewLink} target="_blank" rel="noreferrer" className="btn-secondary px-3 py-1.5 text-xs">Abrir en Drive ↗</a>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
