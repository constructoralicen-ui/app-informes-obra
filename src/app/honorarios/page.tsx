import { redirect } from "next/navigation";
import { requerirAdmin } from "@/lib/auth";
import { moverMes, recomendar } from "./_lib/calculo";
import { cargarMes, instalado, ipcPublicado, leerAsignaciones, leerColaboradores, leerConfig, leerEstimaciones, leerHonorarios, leerMeses, mesElegido } from "./_lib/datos";
import { AjusteMes } from "./_componentes/AjusteMes";
import { Configuracion } from "./_componentes/Configuracion";
import { HistoricoAjustes } from "./_componentes/HistoricoAjustes";
import { ElegirMes, Vistas } from "./_componentes/Pestanas";

/** Buscar las estimaciones del IPC lee varias notas. */
export const maxDuration = 300;

const VISTAS = [
  { clave: "ajuste", texto: "Ajuste del mes" },
  { clave: "historico", texto: "Histórico" },
  { clave: "configuracion", texto: "Configuración" },
];

/** Pestaña 1: ajuste mensual del honorario base, histórico y configuración. */
export default async function AjustePage({ searchParams }: PageProps<"/honorarios">) {
  const [{ supabase: db }, q] = await Promise.all([requerirAdmin(), searchParams]);
  if (!(await instalado(db))) return null;
  const [colaboradores, meses] = await Promise.all([leerColaboradores(db), leerMeses(db)]);
  // Recién instalado: lo primero es cargar los colaboradores
  if (!q.ver && !colaboradores.length) redirect("/honorarios?ver=configuracion");
  const ver = VISTAS.find((v) => v.clave === q.ver)?.clave ?? "ajuste";

  let contenido: React.ReactNode;
  if (ver === "configuracion") {
    const [d, asignaciones] = await Promise.all([cargarMes(db, mesElegido(undefined, meses)), leerAsignaciones(db)]);
    contenido = (
      <Configuracion
        {...{ colaboradores, asignaciones }} config={d.config} obras={d.obras} periodo={d.periodo} actividad={d.actividad}
        costos={Object.fromEntries(d.personas.map((p) => [p.colaborador.id, p.total.costo]))}
      />
    );
  } else {
    const [config, honorarios, ipc] = await Promise.all([leerConfig(db), leerHonorarios(db), ipcPublicado()]);
    if (ver === "historico") contenido = <HistoricoAjustes {...{ meses, colaboradores, honorarios, ipc }} />;
    else {
      const periodo = mesElegido(q.mes, meses);
      // El IPC oficial del mes anterior o, si todavía no salió, el último publicado
      const ultimo = Object.keys(ipc).filter((p) => p < periodo).sort().at(-1);
      const estimaciones = await leerEstimaciones(db, periodo);
      const mes = meses.find((m) => m.periodo === periodo) ?? null;
      const filas = colaboradores.flatMap((c) => {
        const suyos = honorarios.filter((h) => h.colaborador_id === c.id);
        const guardado = suyos.find((h) => h.periodo === periodo)?.base ?? null;
        if (!c.activo && guardado == null) return [];
        const previo = suyos.filter((h) => h.periodo < periodo).at(-1);
        return [{ id: c.id, nombre: c.nombre, puesto: c.puesto, ajusta: c.ajusta, anterior: previo ? { periodo: previo.periodo, base: previo.base } : null, guardado }];
      });
      const opciones = [...new Set([...meses.map((m) => m.periodo), periodo, moverMes(meses.at(-1)?.periodo ?? periodo, 1)])].sort().reverse();
      contenido = (
        <>
          <ElegirMes periodo={periodo} meses={opciones} />
          <AjusteMes key={`${periodo}-${mes?.estado}`} {...{ periodo, mes, filas, estimaciones }} redondeo={config.redondeo} recomendacion={recomendar(periodo, meses, ipc, estimaciones)} oficial={ultimo ? { periodo: ultimo, ipc: ipc[ultimo] } : null} />
        </>
      );
    }
  }
  return (
    <div className="space-y-4">
      <Vistas vistas={VISTAS} actual={ver} />
      {contenido}
    </div>
  );
}
