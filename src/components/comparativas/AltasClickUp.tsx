import Link from "next/link";
import { requerirBackPresupuestos } from "@/lib/auth";
import { obtenerCampos } from "@/lib/clickup";
import { faltaMigracion } from "@/lib/comparativas/datos";
import { listaDirectorio, type TipoAlta } from "@/lib/comparativas/clickup";
import { camposFicha, type CampoFicha } from "@/lib/fichas";
import { Altas, type Alta } from "./Altas";

type Persona = { nombre: string | null; email: string };
interface AltaDB {
  id: string;
  tipo: TipoAlta;
  nombre: string;
  parecido: string | null;
  comparado: boolean;
  created_at: string;
  comparativa_id: string | null;
  comp_comparativas: { nombre: string; profiles: Persona | null } | null;
  obras: { nombre: string } | null;
  profiles: Persona | null;
}

const nombreDe = (p: Persona | null) => p?.nombre || p?.email || null;

/** Contratistas y proveedores de las comparativas que no están en ClickUp. */
export async function AltasClickUp() {
  const { supabase, perfil } = await requerirBackPresupuestos();
  const [{ data, error }, lista] = await Promise.all([
    supabase
      .from("comp_altas_clickup")
      .select("id, tipo, nombre, parecido, comparado, created_at, comparativa_id, comp_comparativas(nombre, profiles(nombre, email)), obras(nombre), profiles(nombre, email)")
      .eq("estado", "pendiente")
      .order("created_at", { ascending: false })
      .returns<AltaDB[]>(),
    listaDirectorio(supabase),
  ]);
  if (error) return <p className="card text-sm text-amber-800">{faltaMigracion(error) ? "Falta ejecutar la migración 026 en Supabase." : error.message}</p>;
  const altas = (tipo: TipoAlta): Alta[] =>
    data.filter((a) => a.tipo === tipo).map((a) => ({
      id: a.id,
      nombre: a.nombre,
      parecido: a.parecido,
      comparado: a.comparado,
      comparativaId: a.comparativa_id,
      detalle: [a.comp_comparativas?.nombre, a.obras?.nombre].filter(Boolean).join(" · "),
      encargado: nombreDe(a.comp_comparativas?.profiles ?? a.profiles),
    }));

  let campos: CampoFicha[] = [];
  let problema: string | null = null;
  if (altas("proveedor").length && lista) {
    try {
      campos = camposFicha(await obtenerCampos(lista));
    } catch {
      problema = "ClickUp no respondió: por ahora solo se puede cargar el nombre.";
    }
  }

  return (
    <div className="space-y-6">
      {!data.length && <p className="card text-sm text-slate-500">No hay contratistas ni proveedores nuevos para revisar.</p>}
      <Altas tipo="contratista" titulo="Contratistas nuevos de ClickUp" altas={altas("contratista")} campos={[]}>
        Ganaron una comparativa y no están en el desplegable de contratistas. ClickUp no permite que una app agregue opciones a un
        desplegable: copiá el nombre, agregalo en ClickUp editando ese campo, y después tocá <b>Comprobar en ClickUp</b>.
      </Altas>
      <Altas tipo="proveedor" titulo="Proveedores nuevos a agregar a ClickUp" altas={altas("proveedor")} campos={campos} sinDirectorio={!lista}>
        {lista ? (
          <>Cotizaron en una comparativa y no están en el directorio. Cargá sus datos y subilos. {problema}</>
        ) : (
          <>
            Falta decirle a la app qué lista de ClickUp es el directorio de proveedores.{" "}
            {perfil.rol === "admin" ? <Link href="/configuracion/clickup" className="text-celeste hover:underline">Vincularla en Configuración</Link> : "La vincula el administrador, en Configuración > ClickUp."}
          </>
        )}
      </Altas>
    </div>
  );
}
