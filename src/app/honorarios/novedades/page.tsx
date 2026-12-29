import { mesesParaElegir } from "../_lib/calculo";
import { abrir, cargarMes, conMes, leerColaboradores, leerNovedades, leerViaticosPrevios } from "../_lib/datos";
import { HistoricoNovedades, NovedadesMes } from "../_componentes/Novedades";
import { ElegirMes, Vistas } from "../_componentes/Pestanas";

const VISTAS = [{ clave: "mes", texto: "Novedades del mes" }, { clave: "historico", texto: "Histórico" }];

/** Pestaña 2: adelantos, viáticos, días trabajados y extras, y el total a pagar de cada uno. */
export default async function NovedadesPage({ searchParams }: PageProps<"/honorarios/novedades">) {
  const [db, q] = await Promise.all([abrir(), searchParams]);
  if (!db) return null;
  const ver = q.ver === "historico" ? "historico" : "mes";
  let contenido: React.ReactNode;
  if (ver === "historico") {
    const [novedades, colaboradores] = await Promise.all([leerNovedades(db), leerColaboradores(db)]);
    contenido = <HistoricoNovedades novedades={novedades} nombres={Object.fromEntries(colaboradores.map((c) => [c.id, c.nombre]))} />;
  } else {
    const { meses, periodo, datos: [d, viaticosPrevios] } = await conMes(db, q.mes, (p) => Promise.all([cargarMes(db, p), leerViaticosPrevios(db, p)]));
    contenido = (
      <>
        <ElegirMes periodo={periodo} meses={mesesParaElegir(meses, periodo)} />
        <NovedadesMes key={periodo} periodo={periodo} cerrado={d.mes?.estado === "confirmado"} valores={{ dia: d.config.valor_dia, domingo: d.config.valor_domingo ?? 0, km: d.config.valor_km ?? 0 }} alicuota={d.config.iva} guardadas={d.novedades} viaticosPrevios={viaticosPrevios} personas={d.personas.map(({ colaborador, honorario }) => ({ id: colaborador.id, nombre: colaborador.nombre, base: honorario.base, iva: honorario.iva }))} />
      </>
    );
  }
  return <div className="space-y-4"><Vistas vistas={VISTAS} actual={ver} />{contenido}</div>;
}
