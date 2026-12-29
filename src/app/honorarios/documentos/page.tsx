import { requerirAdmin } from "@/lib/auth";
import { nombreMes } from "../_lib/calculo";
import { instalado } from "../_lib/datos";
import { mailListo } from "../_lib/mail";
import { todasLasFilas } from "@/lib/presupuestos/datos";
import { BorrarDocumento } from "../_componentes/BorrarDocumento";
import { EnviarPorMail } from "../_componentes/EnviarPorMail";

/** Mandar un archivo por mail puede tardar. */
export const maxDuration = 60;

interface Doc { id: string; periodo: string; nombre: string; formato: string; created_at: string }

/** Pestaña 4: todos los archivos exportados, por mes. */
export default async function DocumentosPage() {
  const { supabase: db } = await requerirAdmin();
  if (!(await instalado(db))) return null;
  const docs = await todasLasFilas<Doc>((a, b) => db.from("hon_documentos").select("id, periodo, nombre, formato, created_at").order("periodo", { ascending: false }).order("created_at", { ascending: false }).order("id").range(a, b));
  const meses = [...new Set(docs.map((d) => d.periodo))];
  if (!docs.length) return <p className="card text-slate-600">Todavía no hay archivos. Aparecen acá al exportar una planilla confirmada.</p>;
  return (
    <div className="space-y-3">
      {meses.map((m, i) => {
        const lista = docs.filter((d) => d.periodo === m);
        return (
          <details key={m} open={i === 0} className="card">
            <summary className="cursor-pointer text-lg font-semibold">{nombreMes(m)} <span className="text-sm font-normal text-slate-500">({lista.length})</span></summary>
            <ul className="mt-3 divide-y divide-slate-200 text-sm">
              {lista.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                  <a href={`/honorarios/documentos/${d.id}`} target="_blank" className="min-w-0 flex-1 break-words font-semibold text-celeste hover:underline">{d.formato === "pdf" ? "📕" : "📗"} {d.nombre}</a>
                  <span className="text-slate-500">{new Date(d.created_at).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" })}</span>
                  <EnviarPorMail id={d.id} nombre={d.nombre} listo={mailListo()} />
                  <BorrarDocumento id={d.id} nombre={d.nombre} />
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
