import { requerirAdmin } from "@/lib/auth";
import { TIPOS_NOVEDAD } from "../_lib/calculo";
import { instalado, ipcPublicado, leerColaboradores, leerConfig, leerHonorarios, leerMeses, leerNovedades, leerObras, leerProrrateo } from "../_lib/datos";
import type { Hecho } from "../_lib/analisis";
import { Analisis } from "../_componentes/Analisis";

/** Pestaña 5: consultas sobre todos los meses cargados. */
export default async function AnalisisPage() {
  const { supabase: db } = await requerirAdmin();
  if (!(await instalado(db))) return null;
  const [config, colaboradores, obras, meses, honorarios, novedades, prorrateo, ipc] = await Promise.all([
    leerConfig(db), leerColaboradores(db), leerObras(db), leerMeses(db), leerHonorarios(db), leerNovedades(db), leerProrrateo(db), ipcPublicado(),
  ]);
  if (!honorarios.length) return <p className="card text-slate-600">Todavía no hay meses cargados para analizar.</p>;

  const nombre = new Map(colaboradores.map((c) => [c.id, c.nombre]));
  const obra = new Map(obras.map((o) => [o.id, o]));
  const suHonorario = new Map(honorarios.map((h) => [`${h.periodo}|${h.colaborador_id}`, h]));
  const comun = (periodo: string, id: string) => ({ periodo, colaborador: nombre.get(id) ?? "—", razon: suHonorario.get(`${periodo}|${id}`)?.razon_social ?? "—" });

  // Lo que ganó cada uno. El adelanto no se suma ni se resta: es una parte del honorario que se pagó antes.
  const ganado: Hecho[] = [];
  for (const h of honorarios) ganado.push({ ...comun(h.periodo, h.colaborador_id), concepto: "Honorario base", importe: h.base });
  for (const n of novedades) if (n.tipo !== "adelanto") ganado.push({ ...comun(n.periodo, n.colaborador_id), concepto: TIPOS_NOVEDAD.find((t) => t.clave === n.tipo)!.plural, importe: n.importe });
  // Lo que se cargó a cada obra en la planilla, con IVA
  const costo: Hecho[] = prorrateo.map((p) => ({
    ...comun(p.periodo, p.colaborador_id), concepto: p.concepto === "iva" ? `IVA ${config.iva * 100} %` : "Honorarios",
    obra: obra.get(p.obra_id)?.nombre ?? "—", cliente: obra.get(p.obra_id)?.grupo ?? "Sin cliente", importe: p.importe,
  }));
  return (
    <Analisis
      ganado={ganado}
      costo={costo}
      bases={honorarios.map((h) => ({ periodo: h.periodo, colaborador: nombre.get(h.colaborador_id) ?? "—", base: h.base }))}
      ajustes={meses.filter((m) => honorarios.some((h) => h.periodo === m.periodo)).map((m) => ({ periodo: m.periodo, pct: m.pct, ipc: m.ipc_real ?? ipc[m.periodo] ?? null }))}
    />
  );
}
