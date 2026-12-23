import Link from "next/link";
import { requerirAdmin } from "@/lib/auth";
import { porCliente } from "@/lib/clientes";
import { leerConexion } from "@/lib/drive/conexion";
import { permiteFotos, permiteRenombrar } from "@/lib/drive/fotos";
import { createAdminClient } from "@/lib/supabase/server";
import { Aviso } from "@/components/admin/Aviso";
import { AlbumObra, CrearFaltantes, RenombrarAlbumes, type ObraAlbum } from "@/components/drive/Albumes";

export const maxDuration = 120;

/** Álbum de Google Fotos de cada obra, para las fotos de los partes semanales. */
export default async function GoogleFotosPage() {
  const { supabase } = await requerirAdmin();
  const c = await leerConexion();
  const intro = (
    <p className="text-sm text-slate-500">
      Las fotos de los partes semanales se guardan en el álbum de su obra. Una obra sin álbum las sigue guardando en la app, como hasta ahora.
    </p>
  );
  if (!c?.medios_desde)
    return (
      <section className="space-y-3">
        {intro}
        <Aviso ok={false} mensaje={`Falta ejecutar la migración ${c ? "031_google_fotos.sql" : "030_google_drive.sql, y después la 031_google_fotos.sql,"} en Supabase.`} />
      </section>
    );
  if (!c.refresh_token || !permiteFotos(c.permisos))
    return (
      <section className="space-y-3">
        {intro}
        <div className="card text-sm text-slate-600">
          {c.refresh_token ? "La cuenta está conectada, pero falta el permiso de Google Fotos." : "Todavía no hay una cuenta de Google conectada."}{" "}
          <Link href="/configuracion/google-drive" className="font-semibold text-celeste hover:underline">
            {c.refresh_token ? "Volvé a conectarla desde Google Drive" : "Conectala desde Google Drive"}
          </Link>
          .
        </div>
      </section>
    );

  const [{ data: obras }, { data: albumes }] = await Promise.all([
    supabase.from("obras").select("id, nombre, activa").order("nombre"),
    createAdminClient().from("fotos_albumes").select("obra_id, titulo, enlace"),
  ]);
  const lista: ObraAlbum[] = (obras ?? []).map((o) => {
    const a = albumes?.find((x) => x.obra_id === o.id);
    return { ...o, album: a ? { titulo: a.titulo, enlace: a.enlace } : null };
  });
  // Los primeros se crearon con una aclaración en el nombre; también cuenta una obra que cambió de nombre
  const distintos = lista.filter((o) => o.album && o.album.titulo !== o.nombre);
  const faltan = lista.filter((o) => o.activa && !o.album);

  return (
    <section className="space-y-4">
      {intro}
      <div className="card space-y-2 text-sm text-slate-600">
        <h3 className="font-semibold text-slate-800">Si la obra ya tenía un álbum tuyo</h3>
        <p>Google no deja que la app use álbumes que no creó ella. Para juntar todo en un solo lugar, pasá tus fotos al álbum nuevo:</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Creá acá el álbum de la obra.</li>
          <li>En Google Fotos, abrí tu álbum anterior y seleccioná las fotos.</li>
          <li>Tocá <b>+</b> y después <b>Álbum</b>, y elegí el álbum nuevo de la obra. No ocupan más espacio.</li>
        </ol>
      </div>
      <CrearFaltantes obras={faltan} />
      {distintos.length > 0 && !permiteRenombrar(c.permisos) ? (
        <div className="card text-sm text-slate-600">
          {distintos.length === 1 ? "1 álbum tiene" : `${distintos.length} álbumes tienen`} un nombre distinto al de su obra. Para cambiarlo desde acá Google pide un permiso más:{" "}
          <a href="/api/drive/conectar" className="font-semibold text-celeste hover:underline">volvé a conectar la cuenta</a>, aceptalo y volvé a esta pantalla.
        </div>
      ) : (
        <RenombrarAlbumes obras={distintos} />
      )}
      {!lista.length && <p className="card text-sm text-slate-500">Todavía no hay obras.</p>}
      {porCliente(lista).map(({ cliente, lista: suyas }) => (
        <details key={cliente} open className="group/cli space-y-2">
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-navy px-4 py-3 text-white [&::-webkit-details-marker]:hidden">
            <span className="transition-transform group-open/cli:rotate-90">▶</span>
            <span className="flex-1 text-lg font-semibold">{cliente}</span>
            <span className="text-xs text-white/70">{suyas.filter((o) => o.album).length} de {suyas.length} con álbum</span>
          </summary>
          <div className="card divide-y divide-slate-200 p-0">
            {suyas.map((o) => <AlbumObra key={o.id} obra={o} />)}
          </div>
        </details>
      ))}
    </section>
  );
}
