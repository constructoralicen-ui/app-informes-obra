import { redirect } from "next/navigation";
import { requerirAdmin } from "@/lib/auth";
import { moverMes, recomendar } from "./_lib/calculo";
import { instalado, ipcPublicado, leerAsignaciones, leerColaboradores, leerConfig, leerHonorarios, leerMeses, leerObras, mesElegido } from "./_lib/datos";
import { AjusteMes } from "./_componentes/AjusteMes";
import { Configuracion } from "./_componentes/Configuracion";
import { HistoricoAjustes } from "./_componentes/HistoricoAjustes";
import { ElegirMes, Vistas } from "./_componentes/Pestanas";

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
    const [config, obras, asignaciones, { data: app }] = await Promise.all([
      leerConfig(db), leerObras(db), leerAsignaciones(db),
      db.from("obras").select("id, nombre, clickup_list_id").order("nombre").returns<{ id: string; nombre: string; clickup_list_id: string | null }[]>(),
    ]);
    contenido = <Configuracion {...{ config, colaboradores, obras, asignaciones }} obrasApp={app ?? []} hayMeses={meses.length > 0} />;
  } else {
    const [config, honorarios, ipc] = await Promise.all([leerConfig(db), leerHonorarios(db), ipcPublicado()]);
    if (ver === "historico") contenido = <HistoricoAjustes {...{ meses, colaboradores, honorarios, ipc }} />;
    else {
      const periodo = mesElegido(q.mes, meses);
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
          <AjusteMes key={`${periodo}-${mes?.estado}`} {...{ periodo, mes, filas }} redondeo={config.redondeo} recomendacion={recomendar(periodo, meses, ipc)} />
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
