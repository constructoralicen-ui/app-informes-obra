import Link from "next/link";
import { requerirAdmin } from "@/lib/auth";
import { direccionVuelta, leerConexion, origenApp } from "@/lib/drive/conexion";
import { TIPOS_ACTIVOS } from "@/lib/drive/documentos";
import { pendientesDeDrive } from "@/lib/drive/guardar";
import { fechaHora } from "@/lib/titulos";
import { Aviso } from "@/components/admin/Aviso";
import { ClavesGoogle, Desconectar, GuardarPendientes } from "@/components/drive/ConexionDrive";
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

export default async function AdminDrivePage({ searchParams }: PageProps<"/admin/drive">) {
  const { user } = await requerirAdmin();
  const [{ aviso }, c, origen] = await Promise.all([searchParams, leerConexion(), origenApp()]);
  const titulo = (
    <div>
      <h2 className="text-lg font-semibold">Google Drive</h2>
      <p className="text-sm text-slate-500">
        La app guarda cada documento en la carpeta que elijas, dentro de una subcarpeta por obra, y lo actualiza cuando cambia.
      </p>
    </div>
  );
  if (!c)
    return (
      <section className="space-y-3">
        {titulo}
        <Aviso ok={false} mensaje="Falta ejecutar la migración 030_google_drive.sql en Supabase." />
      </section>
    );

  const conectado = !!c.refresh_token;
  const claves = !!c.client_id && !!c.client_secret;
  const mensaje = typeof aviso === "string" ? AVISOS[aviso] : undefined;
  const algunaCarpeta = TIPOS_ACTIVOS.some((t) => c.carpetas[t]);
  const pendientes = conectado && algunaCarpeta ? await pendientesDeDrive(c) : [];
  const fallas = [...new Set(pendientes.map((p) => p.error).filter((e): e is string => !!e))];

  return (
    <section className="space-y-3">
      {titulo}
      {mensaje && <Aviso {...mensaje} />}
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
            <p className="text-sm text-slate-600">Las claves ya están. Conectá la cuenta y aceptá el acceso a Google Drive.</p>
            <a href="/api/drive/conectar" className="btn-primary">Conectar mi cuenta de Google</a>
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

      {conectado && algunaCarpeta && (
        <div className="card space-y-3">
          <h3 className="font-semibold">Guardado</h3>
          <p className="text-sm text-slate-600">
            Los cambios se guardan solos, unos segundos después de hacerlos. Con este botón se sube lo que ya estaba en la app o lo que haya quedado sin subir.
          </p>
          {fallas.length > 0 && <Aviso ok={false} mensaje={`Lo último que falló: ${fallas.slice(0, 3).join(" · ")}`} />}
          <GuardarPendientes pendientes={pendientes.length} />
          <Link href="/drive" className="inline-block text-sm font-semibold text-celeste hover:underline">📁 Ver las carpetas</Link>
        </div>
      )}
    </section>
  );
}
