import Link from "next/link";
import { Directorio } from "@/components/proveedores/Directorio";
import { requerirBackPresupuestos } from "@/lib/auth";
import { contratistasParaElegir } from "@/lib/desplegables";
import { leerRubrosAsignados } from "@/lib/rubrosContratistas";
import { createAdminClient } from "@/lib/supabase/server";
import { listaDirectorio } from "@/lib/comparativas/clickup";

export const maxDuration = 60; // agregar un proveedor revisa antes que no esté en todo el directorio

export default async function ProveedoresPage() {
  const { supabase, perfil } = await requerirBackPresupuestos();
  const lista = await listaDirectorio(supabase);
  if (!lista)
    return (
      <p className="card text-sm text-slate-600">
        Falta decirle a la app qué lista de ClickUp es el directorio de proveedores.{" "}
        {perfil.rol === "admin" ? <Link href="/configuracion/clickup" className="text-celeste hover:underline">Vincularla en ClickUp</Link> : "La vincula el administrador, en Configuración > ClickUp."}
      </p>
    );
  const [contratistas, asignados] = await Promise.all([contratistasParaElegir(null), leerRubrosAsignados(createAdminClient())]);
  return <Directorio contratistas={contratistas} asignados={asignados} />;
}
