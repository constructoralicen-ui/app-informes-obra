"use client";

import { useState, useTransition } from "react";
import { desconectarDrive, guardarClaves, guardarPendientes, ordenarComparativas } from "@/app/configuracion/google-drive/acciones";
import type { Resultado } from "@/app/acciones";
import { Aviso } from "@/components/admin/Aviso";
import { Copiar } from "./Copiar";

/** Pasos en Google para obtener las claves, con el formulario para pegarlas. */
export function ClavesGoogle({ vuelta, cargadas }: { vuelta: string; cargadas: boolean }) {
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [guardando, iniciar] = useTransition();
  const enlace = "font-semibold text-celeste hover:underline";

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    iniciar(async () => setResultado(await guardarClaves(datos)));
  }

  return (
    <div className="space-y-4">
      <ol className="list-decimal space-y-3 pl-5 text-sm text-slate-700">
        <li>
          Entrá con la cuenta de Google donde querés guardar los archivos a{" "}
          <a href="https://console.cloud.google.com/auth/overview/personal" target="_blank" rel="noreferrer" className={enlace}>la configuración de uso personal ↗</a>.
          Elegí <b>Aplicación web</b> y, en <b>URI de redireccionamiento autorizados</b>, pegá esta dirección:
          <span className="mt-2 flex flex-wrap items-center gap-2">
            <code className="break-all rounded-lg bg-slate-100 px-2 py-1">{vuelta}</code>
            <Copiar texto={vuelta} className="btn-secondary px-3 py-1.5 text-xs">Copiar</Copiar>
          </span>
          <span className="mt-2 block">Aceptá las condiciones y tocá <b>Continuar</b>. Google muestra el ID y el secreto una sola vez: no cierres esa ventana.</span>
        </li>
        <li>
          En ese mismo proyecto, <a href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noreferrer" className={enlace}>habilitá la API de Google Drive ↗</a>.
        </li>
        <li>
          También ahí, <a href="https://console.cloud.google.com/apis/library/photoslibrary.googleapis.com" target="_blank" rel="noreferrer" className={enlace}>habilitá la API de Google Fotos (Photos Library API) ↗</a>.
        </li>
        <li>Pegá acá el ID y el secreto. No los mandes por chat ni por mail.</li>
      </ol>
      <form onSubmit={enviar} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <label><span className="label">ID de cliente</span><input name="client_id" required autoComplete="off" className="input" placeholder="….apps.googleusercontent.com" /></label>
        <label><span className="label">Secreto del cliente</span><input name="client_secret" type="password" required autoComplete="off" className="input" /></label>
        <button className="btn-primary" disabled={guardando}>{guardando ? "Guardando…" : cargadas ? "Reemplazar" : "Guardar"}</button>
      </form>
      {resultado && <Aviso {...resultado} />}
    </div>
  );
}

export function Desconectar() {
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [ocupado, iniciar] = useTransition();
  return (
    <>
      <button
        type="button"
        className="btn-secondary"
        disabled={ocupado}
        onClick={() => confirm("¿Desconectar la cuenta? Los archivos que ya están en Drive no se borran.") && iniciar(async () => setResultado(await desconectarDrive()))}
      >
        Desconectar
      </button>
      {resultado && !resultado.ok && <Aviso {...resultado} />}
    </>
  );
}

/** Sube a Drive todo lo que falta, de a tandas, mostrando cómo va. Con ordenar, pasa las comparativas sueltas a la carpeta de su rubro. */
export function GuardarPendientes({ pendientes, ordenar = false }: { pendientes: number; ordenar?: boolean }) {
  const [avance, setAvance] = useState<{ hechos: number; quedan: number; errores: string[]; fin: boolean } | null>(null);
  const andando = !!avance && !avance.fin;

  async function guardar() {
    const desde = new Date().toISOString();
    let hechos = 0;
    let errores: string[] = [];
    setAvance({ hechos, quedan: pendientes, errores, fin: false });
    try {
      for (;;) {
        const r = await (ordenar ? ordenarComparativas : guardarPendientes)(desde);
        hechos += r.hechos;
        errores = [...errores, ...r.errores];
        // Si una tanda entera falla, el problema es general: no tiene sentido seguir
        const fin = !r.quedan || !r.hechos;
        setAvance({ hechos, quedan: r.quedan, errores, fin });
        if (fin) return;
      }
    } catch {
      setAvance({ hechos, quedan: 0, errores: [...errores, "Se cortó la conexión. Volvé a tocar el botón para seguir."], fin: true });
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" className="btn-primary" disabled={andando || !pendientes} onClick={guardar}>
        {ordenar
          ? andando ? "Ordenando…" : pendientes ? `Ordenar por rubro (${pendientes})` : "Todas están ordenadas"
          : andando ? "Guardando…" : pendientes ? `Guardar en Drive las que faltan (${pendientes})` : "Todas están guardadas en Drive"}
      </button>
      {avance && (
        <p className="text-sm text-slate-600" role="status">
          {avance.hechos} {ordenar ? "ordenadas" : "guardadas"}{avance.quedan ? `, faltan ${avance.quedan}` : ""}
          {avance.errores.length ? `, ${avance.errores.length} con error` : ""}.
          {andando && " No cierres esta página."}
        </p>
      )}
      {avance?.fin && avance.errores.length > 0 && (
        <ul className="list-disc rounded-xl bg-red-50 py-2 pl-7 pr-3 text-sm text-red-700">
          {[...new Set(avance.errores)].slice(0, 5).map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
    </div>
  );
}
