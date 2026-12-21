import Link from "next/link";
import { requerirUsuario } from "@/lib/auth";
import { crearPresupuesto } from "./acciones";
import { ElegirObra } from "@/components/presupuestos/ElegirObra";
import { nombrePresupuesto, obraDe } from "@/lib/presupuestos/calculo";
import { pesos } from "@/lib/presupuestos/formato";

interface Fila {
  id: string;
  titulo: string | null;
  obra_id: string | null;
  obra_nombre: string | null;
  iva: number;
  updated_at: string;
  tipo?: "presupuesto" | "materiales";
  obras: { nombre: string } | null;
  profiles: { nombre: string | null; email: string } | null;
  pres_items: { cantidad: number | null; precio_material: number; precio_mano_obra: number }[];
}

const fecha = (f: string) =>
  new Date(f).toLocaleDateString("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" });

export default async function PresupuestosPage({ searchParams }: PageProps<"/presupuestos">) {
  const { supabase, perfil } = await requerirUsuario();
  const sp = await searchParams;
  const filtro = String(sp.obra ?? "");
  const [{ data: presupuestos }, { data: obras }] = await Promise.all([
    supabase
      .from("pres_presupuestos")
      .select("*, obras(nombre), profiles(nombre, email), pres_items(cantidad, precio_material, precio_mano_obra)")
      .order("updated_at", { ascending: false })
      .limit(500)
      .returns<Fila[]>(),
    supabase.from("obras").select("id, nombre").eq("activa", true).order("nombre"),
  ]);
  const lista = presupuestos ?? [];
  const obrasNuevas = [...new Set(lista.map((p) => p.obra_nombre).filter((n): n is string => !!n))].sort();
  const visibles = filtro
    ? lista.filter((p) => (filtro === "sin" ? !obraDe(p) : p.obra_id === filtro || `nombre:${p.obra_nombre}` === filtro))
    : lista;
  const total = (p: Fila) =>
    p.pres_items.reduce((a, i) => a + Number(i.cantidad ?? 0) * (Number(i.precio_material) + Number(i.precio_mano_obra)), 0) * (1 + Number(p.iva));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-celeste">Presupuestos</p>
          <h1 className="text-2xl font-bold">Presupuestos de obra</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/presupuestos/precios" className="btn-secondary">🔎 Consultar precios</Link>
          {perfil.rol === "admin" && <Link href="/presupuestos/admin" className="btn-secondary">🧮 Back</Link>}
        </div>
      </div>

      <form action={crearPresupuesto} className="card grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <h2 className="text-lg font-semibold sm:col-span-3">Nuevo presupuesto</h2>
        <ElegirObra obras={obras ?? []} obrasNuevas={obrasNuevas} />
        <div>
          <label className="label">Título (opcional)</label>
          <input name="titulo" className="input" placeholder="Ej. Remodelación baño PB" />
        </div>
        <button className="btn-primary">+ Armar presupuesto</button>
      </form>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Guardados</h2>
          <form className="flex gap-2">
            <select name="obra" defaultValue={filtro} className="input">
              <option value="">Todas las obras</option>
              <option value="sin">Sin obra</option>
              {(obras ?? []).filter((o) => lista.some((p) => p.obra_id === o.id)).map((o) => (
                <option key={o.id} value={o.id}>{o.nombre}</option>
              ))}
              {obrasNuevas.map((n) => <option key={n} value={`nombre:${n}`}>{n} (nueva)</option>)}
            </select>
            <button className="btn-secondary">Filtrar</button>
          </form>
        </div>
        {!visibles.length && <p className="card text-sm text-slate-500">Todavía no hay presupuestos.</p>}
        {visibles.map((p) => (
          <Link key={p.id} href={`/presupuestos/${p.id}`} className="card flex flex-wrap items-center gap-x-4 gap-y-1 py-3 hover:border-celeste">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{nombrePresupuesto(p)}{p.tipo === "materiales" && <span className="ml-2 rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-800">Solo materiales</span>}</p>
              <p className="text-sm text-slate-500">
                {obraDe(p) ?? "Sin obra"} · {p.pres_items.length} tareas · {p.profiles?.nombre ?? p.profiles?.email} · {fecha(p.updated_at)}
              </p>
            </div>
            {p.tipo !== "materiales" && <span className="font-semibold text-slate-800">{pesos(total(p))}</span>}
          </Link>
        ))}
      </section>
    </div>
  );
}
