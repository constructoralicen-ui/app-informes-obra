import Link from "next/link";
import { requerirSesion } from "@/lib/auth";

const CUANTAS = 6;

/** En el inicio: acceso directo a las obras con informes o partes más recientes. Si no alcanzan, completa con las demás. */
export async function ObrasRapidas() {
  const { supabase } = await requerirSesion();
  const [{ data: obras }, { data: informes }] = await Promise.all([
    supabase.from("obras").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("informes").select("obra_id").not("obra_id", "is", null).order("created_at", { ascending: false }).limit(200),
  ]);
  if (!obras?.length) return null;
  const porId = new Map(obras.map((o) => [o.id as string, o]));
  // Un Set conserva el orden en que se agregan y no repite
  const orden = new Set([...(informes ?? []).map((i) => i.obra_id as string), ...porId.keys()]);
  const elegidas = [...orden].flatMap((id) => porId.get(id) ?? []).slice(0, CUANTAS);
  return (
    <nav aria-label="Enlaces rápidos a obras" className="col-span-full grid gap-2 sm:grid-cols-2">
      {elegidas.map((o) => (
        <Link key={o.id} href={`/obras/${o.id}`} className="btn-secondary min-w-0 justify-between">
          <span className="truncate" title={o.nombre}>{o.nombre}</span>
          <span aria-hidden>→</span>
        </Link>
      ))}
    </nav>
  );
}
