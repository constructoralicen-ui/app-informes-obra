"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Llave = { id: string; friendly_name?: string; created_at: string; last_used_at?: string };

function nombreDispositivo() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Celular Android";
  if (/Windows/.test(ua)) return "PC Windows";
  if (/Mac OS/.test(ua)) return "Mac";
  return "Dispositivo";
}

function fecha(f?: string) {
  return f ? new Date(f).toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" }) : "";
}

export function IngresoSeguro() {
  const [llaves, setLlaves] = useState<Llave[] | null>(null);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const { data, error } = await createClient().auth.passkey.list();
    if (error) setMensaje({ ok: false, texto: `No se pudieron leer los dispositivos: ${error.message}` });
    setLlaves(data ?? []);
  }, []);

  useEffect(() => {
    let vivo = true;
    createClient()
      .auth.passkey.list()
      .then(({ data }) => vivo && setLlaves(data ?? []));
    return () => {
      vivo = false;
    };
  }, []);

  async function activar() {
    if (!("PublicKeyCredential" in window)) {
      return setMensaje({ ok: false, texto: "Este navegador no permite ingreso con huella. Probá con Chrome o Safari actualizados." });
    }
    setOcupado(true);
    setMensaje(null);
    const supabase = createClient();
    const { data, error } = await supabase.auth.registerPasskey();
    if (error) {
      setOcupado(false);
      const cancelado = "code" in error && error.code === "ERROR_CEREMONY_ABORTED";
      return setMensaje({
        ok: false,
        texto: cancelado ? "Se canceló. Probá de nuevo cuando quieras." : `No se pudo activar: ${error.message}`,
      });
    }
    if (data?.id) await supabase.auth.passkey.update({ passkeyId: data.id, friendlyName: nombreDispositivo() });
    localStorage.setItem("ingreso-seguro", "1");
    setOcupado(false);
    setMensaje({ ok: true, texto: "¡Listo! La próxima vez tocá “Ingresar con huella, Face ID o PIN”." });
    cargar();
  }

  async function quitar(id: string) {
    if (!window.confirm("¿Quitar este dispositivo? Va a tener que entrar con contraseña.")) return;
    const { error } = await createClient().auth.passkey.delete({ passkeyId: id });
    if (error) return setMensaje({ ok: false, texto: `No se pudo quitar: ${error.message}` });
    cargar();
  }

  return (
    <div className="card space-y-4">
      <button className="btn-primary w-full" disabled={ocupado} onClick={activar}>
        {ocupado ? "Esperando confirmación..." : "Activar en este dispositivo"}
      </button>
      {mensaje && <p className={`text-sm ${mensaje.ok ? "text-green-700" : "text-red-600"}`}>{mensaje.texto}</p>}
      <div>
        <h2 className="mb-2 font-semibold">Dispositivos activados</h2>
        {llaves === null ? (
          <p className="text-sm text-slate-500">Cargando...</p>
        ) : llaves.length === 0 ? (
          <p className="text-sm text-slate-500">Todavía ninguno.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {llaves.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 py-2">
                <div>
                  <div className="font-medium">{l.friendly_name || "Dispositivo"}</div>
                  <div className="text-xs text-slate-500">
                    Activado {fecha(l.created_at)}
                    {l.last_used_at ? ` · último uso ${fecha(l.last_used_at)}` : ""}
                  </div>
                </div>
                <button className="text-xs text-red-600 underline" onClick={() => quitar(l.id)}>Quitar</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
