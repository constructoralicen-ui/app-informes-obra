import Link from "next/link";
import { requerirAdmin } from "@/lib/auth";
import { direccionVuelta, leerConexion, origenApp } from "@/lib/drive/conexion";
import { TIPOS_ACTIVOS } from "@/lib/drive/documentos";
import { permiteFotos } from "@/lib/drive/fotos";
import { comparativasSueltas, pendientesDeDrive } from "@/lib/drive/guardar";
import { mediosPendientes } from "@/lib/drive/medios";
import { errorDe } from "@/lib/drive/tipos";
import { fechaHora } from "@/lib/titulos";
import { Aviso } from "@/components/admin/Aviso";
import { ClavesGoogle, Desconectar, GuardarPendientes } from "@/components/drive/ConexionDrive";
import { MudarOriginales } from "@/components/drive/MudarOriginales";
import { ElegirCarpeta } from "@/components/drive/ElegirCarpeta";

export const maxDuration = 120;

const AVISOS: Record<string, { ok: boolean; mensaje: string }> = {
  conectado: { ok: true, mensaje: "Cuenta de Google conectada. Ahora elegí las carpetas." },
  cancelado: { ok: false, mensaje: "No se conectó: se canceló el permiso en Google." },
  vencido: { ok: false, mensaje: "No se conectó: pasó demasiado tiempo. Probá de nuevo." },
  "sin-permiso": { ok: false, mensaje: "No se conectó: en la pantalla de Google hay que aceptar el acceso a Google Drive." },
  "sin-api": { ok: false, mensaje: "La cuenta quedó conectada, pero falta habilitar la API de Google Drive (paso 2). Habilitala, esperá unos minutos y volvé a esta página." },
  error: { ok: false, mensaje: "Google no aceptó la conexión. Revisá que el ID, el secreto y la dirección de redireccionamiento estén bien copiados." },
};

export default async function AdminDrivePage({ searchParams }: PageProps<"/configuracion/google-drive">) {
  const { user } = await requerirAdmin();
  const [{ aviso }, c, origen] = await Promise.all([searchParams, leerConexion(), origenApp()]);
  const intro = (
    <p className="text-sm text-slate-500">
      La app guarda cada documento en la carpeta que elijas, dentro de una subcarpeta por obra (las comparativas, además, por rubro). Las comparativas se guardan solas al finalizarlas; el resto, cuando tocás Guardar en Drive. Las fotos de los informes
      van con ellos; las fotos de los partes van a <Link href="/configuracion/google-fotos" className="font-semibold text-celeste hover:underline">Google Fotos</Link>.
    </p>
  );
  if (!c)
    return (
      <section className="space-y-3">
        {intro}
        <Aviso ok={false} mensaje="Falta ejecutar la migración 030_google_drive.sql en Supabase." />
      </section>
    );

  const conectado = !!c.refresh_token;
  const claves = !!c.client_id && !!c.client_secret;
  const mensaje = typeof aviso === "string" ? AVISOS[aviso] : undefined;
  const algunaCarpeta = TIPOS_ACTIVOS.some((t) => c.carpetas[t]);
  // Si no se puede contar lo que falta, la pantalla se muestra igual y dice por qué
  const problemas: string[] = [];
  const intentar = <T,>(p: Promise<T>) =>
    p.catch((e): null => {
      console.error("Google Drive", e);
      problemas.push(errorDe(e));
      return null;
    });
  const pendientes = conectado && algunaCarpeta ? await intentar(pendientesDeDrive(c)) : [];
  const sueltas = conectado && c.carpetas.comparativa ? await intentar(comparativasSueltas(c)) : [];
  const medios = conectado && c.medios_desde ? await intentar(mediosPendientes(c)) : null;
  const sinAlbum = medios?.esperan.filter((p) => p.destino === "fotos").length ?? 0;
  const sinCarpeta = (medios?.esperan.length ?? 0) - sinAlbum;
  const fallasMedios = [...new Set(medios?.listos.map((p) => p.error).filter((e): e is string => !!e))];
  const fallas = [...new Set((pendientes ?? []).map((p) => p.error).filter((e): e is string => !!e))];

  return (
    <section className="space-y-3">
      {intro}
      {mensaje && <Aviso {...mensaje} />}
      {[...new Set(problemas)].map((m) => <Aviso key={m} ok={false} mensaje={m} />)}
      {c.error && <Aviso ok={false} mensaje={c.error} />}

      <div className="card space-y-3">
        <h3 className="font-semibold">Cuenta</h3>
        {conectado ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-48 flex-1 text-sm text-slate-600">
              {c.cuenta ? <>Conectada: <b>{c.cuenta}</b></> : "Conectada"}
              {c.conectado_at && ` · desde el ${fechaHora(c.conectado_at)}`}
            </p>
            {/* Navegación completa: la ruta redirige a Google */}
            <a href="/api/drive/conectar" className="btn-secondary">Volver a conectar</a>
            <Desconectar />
          </div>
        ) : claves ? (
          <div className="space-y-2">
            <p className="text-sm text-slate-600">Las claves ya están. Conectá la cuenta y aceptá el acceso a Google Drive y Google Fotos.</p>
            <a href="/api/drive/conectar" className="btn-primary">Conectar mi cuenta de Google</a>
            <p className="text-xs text-slate-500">
              ¿Google muestra un error por los permisos de Fotos? <a href="/api/drive/conectar?solo-drive" className="underline">Conectar solo Google Drive</a>
            </p>
          </div>
        ) : (
          <p className="text-sm text-slate-600">Todavía no está conectada. Se hace una sola vez:</p>
        )}
        {claves ? (
          <details>
            <summary className="cursor-pointer text-sm text-slate-500">Ver los pasos o cambiar las claves</summary>
            <div className="mt-3"><ClavesGoogle vuelta={direccionVuelta(origen)} cargadas /></div>
          </details>
        ) : (
          <ClavesGoogle vuelta={direccionVuelta(origen)} cargadas={false} />
        )}
      </div>

      {conectado && (
        <div className="card">
          <h3 className="mb-1 font-semibold">Carpetas</h3>
          {c.usuario_id !== user.id && <p className="text-sm text-slate-500">Las elige quien conectó la cuenta.</p>}
          {TIPOS_ACTIVOS.map((t) => (
            <ElegirCarpeta key={t} tipo={t} actual={c.carpetas[t] ?? null} puede={c.usuario_id === user.id} />
          ))}
        </div>
      )}

      {!c.medios_desde && <Aviso ok={false} mensaje="Para llevar las fotos a Google falta ejecutar la migración 031_google_fotos.sql en Supabase." />}
      {conectado && c.medios_desde && !permiteFotos(c.permisos) && (
        <Aviso ok={false} mensaje="Falta el permiso de Google Fotos. Habilitá la API de Google Fotos (paso 3), tocá Volver a conectar y aceptá los permisos." />
      )}

      {conectado && c.carpetas.comparativa && pendientes && (
        <div className="card space-y-3">
          <h3 className="font-semibold">Comparativas</h3>
          <p className="text-sm text-slate-600">
            Se guarda el PDF; el Excel se descarga desde la app. Se sube solo, unos segundos después de finalizar la comparativa con su ganador; si la volvés a editar, se actualiza cuando la finalizás de nuevo. Con este botón se suben las finalizadas que hayan quedado sin subir.
          </p>
          {fallas.length > 0 && <Aviso ok={false} mensaje={`Lo último que falló: ${fallas.slice(0, 3).join(" · ")}`} />}
          <GuardarPendientes pendientes={pendientes.length} />
          {!!sueltas?.length && (
            <div className="space-y-2 border-t border-slate-200 pt-3">
              <p className="text-sm text-slate-600">
                {sueltas.length === 1 ? "Hay 1 comparativa guardada suelta" : `Hay ${sueltas.length} comparativas guardadas sueltas`} en la carpeta de su obra, de antes de que hubiera una por rubro. Este botón las pasa a la carpeta de su rubro; los enlaces siguen siendo los mismos.
              </p>
              <GuardarPendientes pendientes={sueltas.length} ordenar />
            </div>
          )}
        </div>
      )}
      {conectado && algunaCarpeta && <Link href="/documentos" className="inline-block text-sm font-semibold text-celeste hover:underline">📁 Ver los documentos</Link>}

      {medios && (
        <div className="card space-y-3">
          <h3 className="font-semibold">Fotos</h3>
          <p className="text-sm text-slate-600">
            Las de cada informe o parte nuevo se mudan solas después de procesarlo. El original sale de Supabase recién cuando se comprobó que llegó bien a
            Google, y de cada foto queda una copia chica en la app. Los audios quedan en la app. Este botón muda lo que ya estaba cargado. Las fotos ocupan el espacio de tu cuenta de Google.
          </p>
          {fallasMedios.length > 0 && <Aviso ok={false} mensaje={`Lo último que falló: ${fallasMedios.slice(0, 3).join(" · ")}`} />}
          <MudarOriginales
            fotos={medios.listos.length}
            bytes={medios.listos.reduce((n, p) => n + p.bytes, 0)}
          />
          {sinCarpeta > 0 && (
            <p className="text-sm text-amber-600">
              {sinCarpeta === 1 ? "1 foto de un informe espera" : `${sinCarpeta} fotos de informes esperan`} que elijas arriba la carpeta de Informes de visita.
            </p>
          )}
          {sinAlbum > 0 && (
            <p className="text-sm text-amber-600">
              {sinAlbum === 1 ? "1 foto de un parte espera" : `${sinAlbum} fotos de partes esperan`} que su obra tenga álbum.{" "}
              <Link href="/configuracion/google-fotos" className="font-semibold underline">Crear los álbumes</Link>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
