import { requerirAdmin } from "@/lib/auth";
import { cargarMes, instalado, leerAsignaciones, leerMeses, mesElegido } from "../_lib/datos";
import { ElegirMes } from "../_componentes/Pestanas";
import { Planilla } from "../_componentes/Planilla";

/** Las acciones de esta pantalla leen ClickUp y arman los archivos. */
export const maxDuration = 120;

/** Pestaña 3: obras en filas, colaboradores en columnas y el reparto de cada honorario. */
export default async function PlanillaPage({ searchParams }: PageProps<"/honorarios/planilla">) {
  const [{ supabase: db }, q] = await Promise.all([requerirAdmin(), searchParams]);
  if (!(await instalado(db))) return null;
  const meses = await leerMeses(db);
  const periodo = mesElegido(q.mes, meses);
  const [d, asignaciones, { data: app }] = await Promise.all([
    cargarMes(db, periodo), leerAsignaciones(db),
    db.from("obras").select("id").not("clickup_list_id", "is", null).returns<{ id: string }[]>(),
  ]);
  const conLista = new Set(app?.map((o) => o.id));
  return (
    <div className="space-y-4">
      <ElegirMes periodo={periodo} meses={[...new Set([...meses.map((m) => m.periodo), periodo])].sort().reverse()} />
      <Planilla
        key={`${periodo}-${d.mes?.estado}`}
        periodo={periodo}
        cerrado={d.mes?.estado === "confirmado"}
        personas={d.personas.map((p) => ({ colaborador: { id: p.colaborador.id, nombre: p.colaborador.nombre }, razon: p.honorario.razon_social, total: p.total }))}
        obras={d.obras}
        conClickUp={d.obras.filter((o) => o.activa && o.obra_id && conLista.has(o.obra_id)).map((o) => o.id)}
        razones={d.config.razones}
        campoPago={d.config.campo_pago}
        guardado={d.prorrateo}
        actividad={d.actividad}
        asignaciones={asignaciones}
      />
    </div>
  );
}
