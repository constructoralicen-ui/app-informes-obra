import { requerirSector, requerirSesion } from "@/lib/auth";
import { BotonInicio } from "@/components/BotonInicio";
import { CargaConObra } from "@/components/CargaConObra";
import { sectorDe } from "@/lib/permisos";
import { TIPOS, tipoDe } from "@/lib/tipoInforme";

export const maxDuration = 120; // transcribir una duda grabada puede tardar

/** Informe o parte nuevo desde el inicio: la obra se elige acá, o se carga sin obra. */
export default async function NuevoSinObra({ searchParams }: PageProps<"/informes/nuevo">) {
  const tipo = tipoDe((await searchParams).tipo);
  const { supabase, user } = await requerirSesion();
  const [{ perfil }, { data: obras }, { data: permisos }] = await Promise.all([
    requerirSector(sectorDe(tipo), "edicion"),
    supabase.from("obras").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("obra_miembros").select("obra_id").eq("user_id", user.id).eq("permiso", "editor"),
  ]);
  const editables = (obras ?? []).filter((o) => perfil.rol === "admin" || permisos?.some((m) => m.obra_id === o.id));
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <BotonInicio />
        <h1 className="mt-3 text-2xl font-bold">
          Nuevo <span className={`rounded-lg px-2 ${TIPOS[tipo].chip}`}>{TIPOS[tipo].nombre.toLowerCase()}</span>
        </h1>
      </div>
      <CargaConObra obras={editables} tipo={tipo} />
    </div>
  );
}
