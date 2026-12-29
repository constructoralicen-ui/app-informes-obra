import { requerirAdmin } from "@/lib/auth";
import { cargarMes, instalado, leerColaboradores, leerMeses, leerNovedades, leerViaticosPrevios, mesElegido } from "../_lib/datos";
import { HistoricoNovedades, NovedadesMes } from "../_componentes/Novedades";
import { ElegirMes, Vistas } from "../_componentes/Pestanas";

const VISTAS = [{ clave: "mes", texto: "Novedades del mes" }, { clave: "historico", texto: "Histórico" }];

/** Pestaña 2: adelantos, viáticos, días trabajados y extras, y el total a pagar de cada uno. */
export default async function NovedadesPage({ searchParams }: PageProps<"/honorarios/novedades">) {
  const [{ supabase: db }, q] = await Promise.all([requerirAdmin(), searchParams]);
  if (!(await instalado(db))) return null;
  const meses = await leerMeses(db);
  const ver = q.ver === "historico" ? "historico" : "mes";
  let contenido: React.ReactNode;
  if (ver === "historico") {
    const [novedades, colaboradores] = await Promise.all([leerNovedades(db), leerColaboradores(db)]);
    contenido = <HistoricoNovedades novedades={novedades} nombres={Object.fromEntries(colaboradores.map((c) => [c.id, c.nombre]))} />;
  } else {
    const periodo = mesElegido(q.mes, meses);
    const [d, viaticosPrevios] = await Promise.all([cargarMes(db, periodo), leerViaticosPrevios(db, periodo)]);
    contenido = (
      <>
        <ElegirMes periodo={periodo} meses={[...new Set([...meses.map((m) => m.periodo), periodo])].sort().reverse()} />
        <NovedadesMes key={periodo} periodo={periodo} cerrado={d.mes?.estado === "confirmado"} valorDia={d.config.valor_dia} alicuota={d.config.iva} guardadas={d.novedades} viaticosPrevios={viaticosPrevios} personas={d.personas.map(({ colaborador, honorario }) => ({ id: colaborador.id, nombre: colaborador.nombre, base: honorario.base, iva: honorario.iva }))} />
      </>
    );
  }
  return <div className="space-y-4"><Vistas vistas={VISTAS} actual={ver} />{contenido}</div>;
}
