import Link from "next/link";
import { Directorio } from "@/components/proveedores/Directorio";
import { requerirBackPresupuestos } from "@/lib/auth";
import { listaDirectorio } from "@/lib/comparativas/clickup";
import { leerFichas } from "@/lib/fichas";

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
  const datos = await leerFichas(lista).catch((e) => {
    console.error("No se pudo leer el directorio de proveedores", e);
    return null;
  });
  if (!datos) return <p className="card text-sm text-amber-800">ClickUp no respondió y no se pudo traer el directorio. Recargá la página en un momento.</p>;
  return <Directorio {...datos} />;
}
