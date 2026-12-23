import Link from "next/link";
import { requerirAdmin } from "@/lib/auth";
import { BotonPrueba } from "@/components/admin/BotonPrueba";
import { ABIERTAS, CLAVES, leerPrueba, VARIANTES, type Prueba, type TareaComparada } from "@/lib/pruebaInformes";
import type { ContenidoInforme, Tarea } from "@/lib/tipos";

export const maxDuration = 300; // repetir los informes con la IA tarda

type Informe = {
  id: string;
  obra_id: string;
  titulo: string | null;
  tipo: string;
  contenido: ContenidoInforme | null;
  created_at: string;
  tanda_id: string | null;
  tanda_orden: number | null;
  obras: { nombre: string } | null;
  tandas: { titulo: string | null } | null;
  archivos: { tipo: string }[];
};
type Columna = { nombre: string; detalle: string; costo: number | null; contenido: Partial<ContenidoInforme> | null; tareas: TareaComparada[] };

const dolares = (n: number) => `US$ ${n.toFixed(3).replace(".", ",")}`;
const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const suma = <T,>(l: T[], f: (x: T) => number) => l.reduce((s, x) => s + f(x), 0);

/** Cada carga del usuario: una visita con todas sus notas, o un informe o parte suelto. */
function agrupar(informes: Informe[]) {
  const cargas = new Map<string, Informe[]>();
  for (const i of informes) cargas.set(i.tanda_id ?? i.id, [...(cargas.get(i.tanda_id ?? i.id) ?? []), i]);
  return [...cargas].map(([clave, lista]) => ({ clave, lista: lista.sort((a, b) => (a.tanda_orden ?? 0) - (b.tanda_orden ?? 0)) }));
}

export default async function PruebaInformesPage({ searchParams }: PageProps<"/configuracion/prueba-informes">) {
  const { supabase, user } = await requerirAdmin();
  const { carga } = await searchParams;
  const { data, error } = await supabase
    .from("informes")
    .select("id, obra_id, titulo, tipo, contenido, created_at, tanda_id, tanda_orden, obras(nombre), tandas(titulo), archivos(tipo)")
    .eq("autor_id", user.id)
    .eq("estado", "listo")
    .order("created_at", { ascending: false })
    .limit(60)
    .returns<Informe[]>();
  if (error) return <p className="card text-sm text-red-600">No se pudieron leer los informes: {error.message}</p>;
  const cargas = agrupar(data ?? []).slice(0, 5);
  const elegida = cargas.find((c) => c.clave === carga) ?? cargas[0];
  if (!elegida) return <p className="card text-sm text-slate-500">Todavía no cargaste ningún informe.</p>;

  const ids = elegida.lista.map((i) => i.id);
  const [{ data: consumos }, { data: tareas }, pruebas] = await Promise.all([
    supabase.from("consumo_ia").select("informe_id, tokens_salida, costo_usd").in("informe_id", ids).eq("proveedor", "claude").order("created_at"),
    supabase.from("tareas").select("*").in("informe_id", ids).order("created_at").returns<Tarea[]>(),
    Promise.all(elegida.lista.map((i) => Promise.all(CLAVES.map((v) => leerPrueba(i, v))))),
  ]);
  // El primer consumo es el de armar el informe; los siguientes pueden ser de sugerencias de presupuesto
  const original = elegida.lista.map((i) => consumos?.find((c) => c.informe_id === i.id));
  const costoActual = original.every(Boolean) ? suma(original, (c) => Number(c!.costo_usd)) : null;
  const completas = (n: number): Prueba[] | null => (pruebas.every((p) => p[n]) ? pruebas.map((p) => p[n]!) : null);
  const totales = CLAVES.map((_, n) => {
    const p = completas(n);
    return p && suma(p, (x) => x.consumo.costo_usd);
  });
  // Las fotos ya guardadas en Google quedan más chicas en la app y cuestan menos: para comparar parejo,
  // la entrada del actual se cuenta con las mismas fotos de la prueba (mismo modelo, mismo pedido).
  const medio = completas(CLAVES.indexOf("opus-medio"));
  const actualParejo =
    medio && costoActual !== null ? suma(medio, (p) => p.consumo.costo_usd - p.consumo.tokens_salida * 20e-6) + suma(original, (c) => c!.tokens_salida * 20e-6) : null;
  const faltan = pruebas.some((p) => ABIERTAS.some((v) => !p[CLAVES.indexOf(v)]));
  const fotos = suma(elegida.lista, (i) => i.archivos.filter((a) => a.tipo === "foto").length);
  const audios = suma(elegida.lista, (i) => i.archivos.filter((a) => a.tipo === "audio").length);
  const fecha = (i: Informe) => new Date(i.created_at).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const nombreCarga = (l: Informe[]) => `${l[0].obras?.nombre ?? "Sin obra"} · ${l[0].tandas?.titulo ?? l[0].titulo ?? "Informe"} · ${fecha(l[0])}`;

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <p className="text-sm text-slate-600">
          Repite un informe tuyo con las mismas fotos y audios, con una opción más económica de la IA. El informe original, sus tareas y ClickUp no cambian.
        </p>
        <div className="flex flex-col gap-1 text-sm">
          {cargas.map((c) => (
            <Link key={c.clave} href={`?carga=${c.clave}`} className={c === elegida ? "font-semibold" : "text-celeste hover:underline"}>
              {c === elegida ? "✓ " : ""}{nombreCarga(c.lista)}
            </Link>
          ))}
        </div>
        <p className="text-sm">
          {cuenta(fotos, "foto", "fotos")} y {cuenta(audios, "audio", "audios")}
          {costoActual !== null && <> · costó <b>{dolares(costoActual)}</b></>}
        </p>
        {faltan && (
          <BotonPrueba
            key={elegida.clave}
            informes={ids}
            texto={costoActual !== null ? `Hacer la prueba (gasta hasta ${dolares(costoActual * 0.75)} de tu saldo)` : "Hacer la prueba (gasta saldo de Claude)"}
          />
        )}
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Total nombre="Como está hoy" detalle="Opus 5.5, nivel alto" costo={costoActual} />
        {CLAVES.map((v, n) => (totales[n] !== null || ABIERTAS.includes(v)) && (
          <Total
            key={v}
            nombre={VARIANTES[v].nombre}
            detalle={VARIANTES[v].detalle}
            costo={totales[n]}
            ahorro={totales[n] !== null && (actualParejo ?? costoActual) ? 1 - totales[n] / (actualParejo ?? costoActual)! : null}
          />
        ))}
      </section>
      {actualParejo !== null && costoActual !== null && Math.abs(actualParejo - costoActual) > 0.002 && (
        <p className="text-xs text-slate-500">
          La prueba usa las fotos como están guardadas ahora, más chicas que cuando se cargaron. Con esas mismas fotos, el informe de hoy costaría {dolares(actualParejo)}: el ahorro se calcula contra ese número.
        </p>
      )}

      {elegida.lista.map((i, k) => {
        const columnas: Columna[] = [
          {
            nombre: "Como está hoy",
            detalle: "Opus 5.5, nivel alto",
            costo: original[k] ? Number(original[k].costo_usd) : null,
            contenido: i.contenido,
            tareas: (tareas ?? [])
              .filter((t) => t.informe_id === i.id)
              .map((t) => ({
                titulo: t.titulo, rubro: t.rubro ?? "", prioridad: t.prioridad, ubicacion: t.ubicacion ?? "", unidad: t.unidad ?? "",
                cantidad: t.cantidad === null ? "" : String(t.cantidad), subobra: t.subobra ?? "", encargado: t.encargado ?? "", fotos: t.fotos ?? [],
              })),
          },
          ...CLAVES.flatMap((v, n) => {
            const p = pruebas[k][n];
            return p ? [{ ...VARIANTES[v], costo: p.consumo.costo_usd, contenido: p.resultado.informe, tareas: p.resultado.tareas }] : [];
          }),
        ];
        if (columnas.length === 1) return null;
        return (
          <section key={i.id} className="space-y-2">
            <h2 className="font-semibold">
              <Link href={`/informes/${i.id}`} className="hover:underline">{i.titulo ?? "Informe"}</Link>
            </h2>
            <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-4">
              {columnas.map((c) => <Resultado key={c.nombre} c={c} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Total({ nombre, detalle, costo, ahorro }: { nombre: string; detalle: string; costo: number | null; ahorro?: number | null }) {
  return (
    <div className="card">
      <p className="font-semibold">{nombre}</p>
      <p className="text-xs text-slate-500">{detalle}</p>
      <p className="mt-2 text-xl font-semibold">{costo === null ? "Sin datos" : dolares(costo)}</p>
      {ahorro != null && <p className="text-sm text-slate-600">{ahorro >= 0 ? `${Math.round(ahorro * 100)}% menos` : `${Math.round(-ahorro * 100)}% más`}</p>}
    </div>
  );
}

function Lista({ titulo, items }: { titulo: string; items: string[] | undefined }) {
  if (!items?.length) return null;
  return (
    <div>
      <p className="label">{titulo}</p>
      <ul className="list-disc space-y-1 pl-4">{items.map((x, n) => <li key={n}>{x}</li>)}</ul>
    </div>
  );
}

function Resultado({ c }: { c: Columna }) {
  return (
    <article className="card space-y-3 text-sm">
      <div>
        <p className="font-semibold">{c.nombre}</p>
        <p className="text-xs text-slate-500">{c.detalle}{c.costo !== null && ` · ${dolares(c.costo)}`}</p>
      </div>
      <div>
        <p className="label">{cuenta(c.tareas.length, "tarea", "tareas")}</p>
        <ol className="list-decimal space-y-2 pl-4">
          {c.tareas.map((t, n) => (
            <li key={n}>
              {t.titulo}
              <span className="block text-xs text-slate-500">
                {[t.rubro, [t.cantidad, t.unidad].filter(Boolean).join(" "), t.subobra, t.ubicacion, t.encargado, `prioridad ${t.prioridad}`, t.fotos.length && `fotos ${t.fotos.join(", ")}`].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ol>
      </div>
      {c.contenido?.resumen && <div><p className="label">Resumen</p><p>{c.contenido.resumen}</p></div>}
      {c.contenido?.avance_general && <div><p className="label">Avance general</p><p>{c.contenido.avance_general}</p></div>}
      <Lista titulo="Hallazgos" items={c.contenido?.hallazgos?.map((h) => `${h.rubro}: ${h.descripcion}`)} />
      <Lista titulo="Pendientes y riesgos" items={c.contenido?.pendientes_y_riesgos} />
      <Lista titulo="Fotos" items={c.contenido?.observaciones_fotos?.map((f) => `Foto ${f.foto}: ${f.descripcion}`)} />
      <Lista titulo="Próximos pasos" items={c.contenido?.proximos_pasos} />
    </article>
  );
}
