import { mesesParaElegir } from "../_lib/calculo";
import { abrir, cargarMes, conMes, leerAsignaciones, leerIvaPrevio } from "../_lib/datos";
import { ElegirMes } from "../_componentes/Pestanas";
import { Planilla } from "../_componentes/Planilla";

/** Las acciones de esta pantalla leen ClickUp y arman los archivos. */
export const maxDuration = 120;

/** Pestaña 3: obras en filas, colaboradores en columnas y el reparto de cada honorario. */
export default async function PlanillaPage({ searchParams }: PageProps<"/honorarios/planilla">) {
  const [db, q] = await Promise.all([abrir(), searchParams]);
  if (!db) return null;
  const { meses, periodo, datos: [d, asignaciones, ivaPrevio] } = await conMes(db, q.mes, (p) => Promise.all([cargarMes(db, p), leerAsignaciones(db), leerIvaPrevio(db, p)]));
  return (
    <div className="space-y-4">
      <ElegirMes periodo={periodo} meses={mesesParaElegir(meses, periodo)} />
      <Planilla
        key={`${periodo}-${d.mes?.estado}`}
        periodo={periodo}
        cerrado={d.mes?.estado === "confirmado"}
        personas={d.personas.map((p) => ({ colaborador: { id: p.colaborador.id, nombre: p.colaborador.nombre, puesto: p.colaborador.puesto, pct_oficina: p.colaborador.pct_oficina }, razon: p.honorario.razon_social, total: p.total }))}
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
