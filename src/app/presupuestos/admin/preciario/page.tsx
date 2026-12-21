import Link from "next/link";
import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { eliminarMaterial, guardarMaterial } from "../acciones";
import { ImportarPreciario } from "@/components/presupuestos/ImportarPreciario";
import { BotonConfirmar } from "@/components/presupuestos/BotonConfirmar";
import { numeroCampo, pesos, UNIDADES } from "@/lib/presupuestos/formato";
import { claveTexto } from "@/lib/presupuestos/texto";
import { todasLasFilas } from "@/lib/presupuestos/datos";

interface Material {
  id: string;
  codigo: string | null;
  nombre: string;
  unidad: string;
  precio: number | null;
  proveedor: string | null;
  updated_at: string;
  pres_consumos: { count: number }[];
}

export default async function PreciarioPage({ searchParams }: PageProps<"/presupuestos/admin/preciario">) {
  const { supabase } = await requerirAdmin();
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim();
  const soloSinPrecio = sp.sinprecio === "1";
  const materiales = await todasLasFilas<Material>((a, b) =>
    supabase
      .from("pres_materiales")
      .select("id, codigo, nombre, unidad, precio, proveedor, updated_at, pres_consumos(count)")
      .order("nombre")
      .range(a, b),
  );
  const buscado = claveTexto(q);
  const visibles = materiales.filter(
    (m) =>
      (!buscado || claveTexto(`${m.nombre} ${m.codigo ?? ""} ${m.proveedor ?? ""}`).includes(buscado)) &&
      (!soloSinPrecio || m.precio == null),
  );
  const sinPrecio = materiales.filter((m) => m.precio == null).length;
  const usos = (m: Material) => m.pres_consumos?.[0]?.count ?? 0;
  const fila = "grid grid-cols-2 items-center gap-2 md:grid-cols-[6rem_1fr_6rem_9rem_12rem_5rem_5.5rem]";

  return (
    <div className="space-y-6">
      <ImportarPreciario />

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Preciario de materiales</h2>
            <p className="text-sm text-slate-500">
              {materiales.length} materiales{sinPrecio > 0 && <span className="text-amber-600"> · {sinPrecio} sin precio</span>}.
              Es la misma lista que usan los consumos de cada tarea.
            </p>
          </div>
          <a href="/api/presupuestos/preciario/excel" className="btn-secondary">⬇ Descargar Excel</a>
        </div>

        <form className="flex flex-wrap gap-2">
          <input name="q" defaultValue={q} placeholder="Buscar material, código o proveedor…" className="input max-w-sm" />
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" name="sinprecio" value="1" defaultChecked={soloSinPrecio} /> Solo sin precio
          </label>
          <button className="btn-secondary">Buscar</button>
          {(q || soloSinPrecio) && <Link href="/presupuestos/admin/preciario" className="btn-secondary">Limpiar</Link>}
        </form>

        <form action={guardarMaterial} className={`card ${fila} border-dashed`}>
          <input name="codigo" placeholder="Código" className="input" />
          <input name="nombre" required placeholder="Nuevo material" className="input col-span-2 md:col-span-1" />
          <input name="unidad" required placeholder="Unidad" list="unidades-pr" className="input" />
          <input name="precio" placeholder="$ Precio" inputMode="decimal" className="input" />
          <input name="proveedor" placeholder="Proveedor" className="input" />
          <span />
          <button className="btn-primary">+ Agregar</button>
        </form>

        <div className="card space-y-1 p-3">
          <div className={`hidden px-1 text-xs font-semibold uppercase text-slate-500 md:grid ${fila}`}>
            <span>Código</span><span>Material</span><span>Unidad</span><span>Precio</span><span>Proveedor</span><span>Usos</span><span />
          </div>
          {!visibles.length && <p className="p-2 text-sm text-slate-500">No hay materiales para mostrar.</p>}
          {visibles.map((m) => (
            <div key={m.id} className={`${fila} rounded-xl p-1 hover:bg-slate-50`}>
              <form action={guardarMaterial} id={`m-${m.id}`} className="contents">
                <input type="hidden" name="id" value={m.id} />
                <input name="codigo" defaultValue={m.codigo ?? ""} className="input" aria-label="Código" />
                <input name="nombre" defaultValue={m.nombre} className="input col-span-2 md:col-span-1" aria-label="Material" />
                <input name="unidad" defaultValue={m.unidad} list="unidades-pr" className="input" aria-label="Unidad" />
                <input
                  name="precio"
                  defaultValue={numeroCampo(m.precio)}
                  inputMode="decimal"
                  className={`input ${m.precio == null ? "border-amber-500" : ""}`}
                  placeholder="Sin precio"
                  aria-label="Precio"
                  title={m.precio != null ? `${pesos(m.precio)} · actualizado ${new Date(m.updated_at).toLocaleDateString("es-AR")}` : undefined}
                />
                <input name="proveedor" defaultValue={m.proveedor ?? ""} className="input" aria-label="Proveedor" />
                <span className="text-sm text-slate-500" title="Tareas que usan este material">{usos(m)}</span>
              </form>
              <div className="flex gap-1">
                <button form={`m-${m.id}`} className="btn-secondary px-2 py-1.5" title="Guardar">💾</button>
                {usos(m) === 0 && (
                  <form action={eliminarMaterial}>
                    <input type="hidden" name="id" value={m.id} />
                    <BotonConfirmar mensaje={`¿Eliminar "${m.nombre}" del preciario?`} className="btn-secondary px-2 py-1.5 text-red-600">✕</BotonConfirmar>
                  </form>
                )}
              </div>
            </div>
          ))}
        </div>
        <datalist id="unidades-pr">{UNIDADES.map((u) => <option key={u} value={u} />)}</datalist>
      </section>
    </div>
  );
}
