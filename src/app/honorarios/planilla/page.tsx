import { requerirAdmin } from "@/lib/auth";
import { cargarMes, instalado, leerAsignaciones, leerIvaPrevio, leerMeses, mesElegido } from "../_lib/datos";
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
  const [d, asignaciones, ivaPrevio] = await Promise.all([cargarMes(db, periodo), leerAsignaciones(db), leerIvaPrevio(db, periodo)]);
  return (
    <div className="space-y-4">
      <ElegirMes periodo={periodo} meses={[...new Set([...meses.map((m) => m.periodo), periodo])].sort().reverse()} />
      <Planilla
        key={`${periodo}-${d.mes?.estado}`}
        periodo={periodo}
        cerrado={d.mes?.estado === "confirmado"}
        personas={d.personas.map((p) => ({ colaborador: { id: p.colaborador.id, nombre: p.colaborador.nombre, puesto: p.colaborador.puesto }, razon: p.honorario.razon_social, total: p.total }))}
        obras={d.obras}
        conClickUp={!!d.config.lista_clickup}
        razones={d.config.razones}
        guardado={d.prorrateo}
        actividad={d.actividad}
        asignaciones={asignaciones}
        ivaPrevio={ivaPrevio}
        delMes={{ agregadas: d.mes?.obras_agregadas ?? [], quitadas: d.mes?.obras_quitadas ?? [] }}
      />
    </div>
  );
}
