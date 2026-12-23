import Link from "next/link";
import { requerirAdmin } from "@/lib/auth";
import { IndicacionesIA } from "@/components/admin/IndicacionesIA";
import { SugerenciasIA } from "@/components/admin/SugerenciasIA";
import { opcionesVigentes } from "@/lib/desplegables";
import { parsearOpciones } from "@/lib/guia";
import { buscadorParecidas } from "@/lib/presupuestos/parecidas";
import { claveTexto } from "@/lib/presupuestos/texto";
import type { ItemCatalogo } from "@/lib/presupuestos/sugerenciasPrecio";
import type { SugerenciaIA } from "@/lib/tiposSugerencias";

const CAMPOS = "*, ia_sugerencias_usos(informe_id, frase, informes(titulo, created_at, obras(nombre)))";

export default async function AdminIaPage() {
  const { supabase } = await requerirAdmin();
  const [{ data: ajustes }, pendientes, resueltas, { data: rubrosMadre }, { data: catalogo }] = await Promise.all([
    supabase.from("ajustes").select("clave, valor").in("clave", ["indicaciones_ia", "opciones_guia"]),
    supabase.from("ia_sugerencias").select(CAMPOS).eq("estado", "pendiente").order("created_at", { ascending: false }).limit(200).returns<SugerenciaIA[]>(),
    supabase.from("ia_sugerencias").select(CAMPOS).neq("estado", "pendiente").order("resuelta_at", { ascending: false }).limit(50).returns<SugerenciaIA[]>(),
    supabase.from("pres_rubros").select("id, nombre").eq("activo", true).order("orden"),
    supabase.rpc("pres_catalogo_sugerir"),
  ]);
  const ajuste = (clave: string) => ajustes?.find((a) => a.clave === clave)?.valor;
  const opciones = await opcionesVigentes(parsearOpciones(ajuste("opciones_guia")), null);

  const items = (catalogo ?? []) as ItemCatalogo[];
  const porId = new Map(items.map(({ id, tipo, nombre, rubro }) => [id, { id, tipo, nombre, rubro }]));
  // El mismo nombre puede estar en varios rubros: alcanza con mostrarlo una vez
  const parecidas = buscadorParecidas([...new Map(items.map((i) => [`${i.tipo}|${claveTexto(i.nombre)}`, i])).values()]);

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <IndicacionesIA valor={ajuste("indicaciones_ia") ?? ""} />
        <p className="text-sm text-slate-500">
          La guía de lenguaje de obra y el glosario se cargan en{" "}
          <Link href="/configuracion/importar/guia" className="text-celeste hover:underline">Configuración &gt; Importar guía de lenguaje de obra</Link>.
        </p>
      </section>
      {pendientes.error ? (
        <p className="card text-sm text-amber-700">
          {["PGRST200", "PGRST205", "42P01"].includes(pendientes.error.code)
            ? "Para ver las sugerencias de la IA falta ejecutar la migración 034 en Supabase."
            : `No se pudieron leer las sugerencias: ${pendientes.error.message}`}
        </p>
      ) : (
        <SugerenciasIA
          pendientes={pendientes.data.map((s) => ({
            ...s,
            parecidas: parecidas([s.expresion, s.propuesta].filter(Boolean).join(" "), s.rubro).flatMap((id) => porId.get(id) ?? []),
          }))}
          resueltas={resueltas.data ?? []}
          rubros={opciones.rubros}
          rubrosMadre={rubrosMadre ?? []}
          unidades={opciones.unidades}
        />
      )}
    </div>
  );
}
