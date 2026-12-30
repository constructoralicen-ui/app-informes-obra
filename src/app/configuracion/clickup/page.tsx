import { Suspense } from "react";
import Link from "next/link";
import { requerirAdmin } from "@/lib/auth";
import { DirectorioProveedores } from "@/components/comparativas/DirectorioProveedores";
import { CLAVE_DIRECTORIO } from "@/lib/comparativas/clickup";
import { ListaDudas } from "@/components/admin/ListaDudas";
import { CLAVE_LISTA_DUDAS, LISTA_POR_DEFECTO, datosDeLista, listaDudas } from "@/lib/dudas";
import { ActivarSincronizacion } from "@/components/ActivarSincronizacion";

/** Qué lista reciben hoy las dudas, preguntándole a ClickUp. */
async function ListaEnUso() {
  const { supabase } = await requerirAdmin();
  const uso = await listaDudas(supabase)
    .then(async (id) => (id ? { id, nombre: (await datosDeLista(id)).nombre } : null))
    .catch(() => undefined);
  if (uso)
    return (
      <p className="text-sm">
        Ahora van a: <a href={`https://app.clickup.com/v/l/li/${uso.id}`} target="_blank" rel="noreferrer" className="font-semibold text-celeste hover:underline">{uso.nombre} ↗</a>
      </p>
    );
  return (
    <p className="text-sm text-amber-800">
      {uso === null ? `La app no encuentra la lista ${LISTA_POR_DEFECTO} en ClickUp: pegá acá el enlace.` : "No se pudo consultar la lista en ClickUp."}
    </p>
  );
}

export default async function AdminClickUpPage() {
  const { supabase } = await requerirAdmin();
  const { data } = await supabase.from("ajustes").select("clave, valor").in("clave", ["clickup_webhooks_activado", CLAVE_DIRECTORIO, CLAVE_LISTA_DUDAS]);
  const valor = (clave: string) => data?.find((a) => a.clave === clave)?.valor ?? null;

  return (
    <section className="space-y-3">
      <p className="text-sm text-slate-500">
        La lista de cada obra se vincula en <Link href="/configuracion/obras-clickup" className="text-celeste hover:underline">Obras con ClickUp</Link>.
      </p>
      <ActivarSincronizacion activado={valor("clickup_webhooks_activado")} />
      <ListaDudas lista={valor(CLAVE_LISTA_DUDAS)}>
        <Suspense fallback={<p className="text-sm text-slate-500">Consultando ClickUp…</p>}><ListaEnUso /></Suspense>
      </ListaDudas>
      <DirectorioProveedores lista={valor(CLAVE_DIRECTORIO)} />
    </section>
  );
}
