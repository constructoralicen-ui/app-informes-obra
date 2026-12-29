import { redirect } from "next/navigation";
import { esPeriodo, moverMes, recomendar } from "./_lib/calculo";
import { abrir, ipcPublicado, leerAsignaciones, leerColaboradores, leerConfig, leerEstimaciones, leerHonorarios, leerMeses, leerObras, mesElegido } from "./_lib/datos";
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
  const [db, q] = await Promise.all([abrir(), searchParams]);
  if (!db) return null;
  // Se piden juntos aunque alguna vista no use todo: así no se espera una consulta detrás de otra
  const [colaboradores, meses, config, previas] = await Promise.all([leerColaboradores(db), leerMeses(db), leerConfig(db), esPeriodo(q.mes) ? leerEstimaciones(db, q.mes) : null]);
  // Recién instalado: lo primero es cargar los colaboradores
  if (!q.ver && !colaboradores.length) redirect("/honorarios?ver=configuracion");
  const ver = VISTAS.find((v) => v.clave === q.ver)?.clave ?? "ajuste";

  let contenido: React.ReactNode;
  if (ver === "configuracion") {
    const [obras, asignaciones] = await Promise.all([leerObras(db), leerAsignaciones(db)]);
    contenido = <Configuracion {...{ config, colaboradores, obras, asignaciones }} />;
  } else {
    const [honorarios, ipc] = await Promise.all([leerHonorarios(db), ipcPublicado()]);
    if (ver === "historico") contenido = <HistoricoAjustes {...{ meses, colaboradores, honorarios, ipc }} />;
    else {
      const periodo = mesElegido(q.mes, meses);
      // El IPC oficial del mes anterior o, si todavía no salió, el último publicado
      const ultimo = Object.keys(ipc).filter((p) => p < periodo).sort().at(-1);
      const estimaciones = previas ?? (await leerEstimaciones(db, periodo));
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
