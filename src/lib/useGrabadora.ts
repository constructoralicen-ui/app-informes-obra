"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { EXT } from "@/lib/medios";

export type MedioGrabado = { blob: Blob; url: string; ext: string };

type WakeLock = { release: () => Promise<void> };
type NavegadorConWakeLock = Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLock> } };

/**
 * Grabación de audio pensada para obra:
 * - Mientras graba, pide que la pantalla no se apague (Wake Lock).
 * - Guarda el audio de a pedacitos (cada 1 segundo), así si el celular igual se bloquea
 *   o corta el micrófono, se conserva lo grabado hasta ese momento.
 * - Si la grabación se corta sola, se libera todo y se puede volver a grabar sin trabarse.
 */
export function useGrabadora(
  alTerminar: (id: string, medio: MedioGrabado, cortado: boolean) => void,
  /** Recibe cada tanto lo grabado hasta el momento, por si la app se cierra en medio de la grabación. */
  alAvanzar?: (id: string, medio: Omit<MedioGrabado, "url">) => void,
) {
  const [grabandoEn, setGrabandoEn] = useState<string | null>(null);
  const [segundos, setSegundos] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const trozos = useRef<Blob[]>([]);
  const lock = useRef<WakeLock | null>(null);
  const actual = useRef<{ id: string; mime: string; pedido: boolean } | null>(null);
  const cb = useRef(alTerminar);
  const avance = useRef(alAvanzar);
  useEffect(() => {
    cb.current = alTerminar;
    avance.current = alAvanzar;
  });
  const resguardar = useCallback(() => {
    const a = actual.current;
    if (a && trozos.current.length) avance.current?.(a.id, { blob: new Blob(trozos.current, { type: a.mime }), ext: EXT[a.mime] ?? "webm" });
  }, []);

  useEffect(() => {
    if (!grabandoEn) return;
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    const copia = setInterval(resguardar, 10000);
    return () => {
      clearInterval(t);
      clearInterval(copia);
    };
  }, [grabandoEn, resguardar]);

  const pedirPantalla = useCallback(async () => {
    try {
      lock.current = (await (navigator as NavegadorConWakeLock).wakeLock?.request("screen")) ?? null;
    } catch {
      lock.current = null;
    }
  }, []);

  /** Cierra la grabación (terminada o cortada) y entrega lo grabado. Se puede llamar varias veces. */
  const terminar = useCallback(() => {
    const a = actual.current;
    if (!a) return;
    actual.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    rec.current = null;
    lock.current?.release().catch(() => {});
    lock.current = null;
    setGrabandoEn(null);
    if (trozos.current.length) {
      const blob = new Blob(trozos.current, { type: a.mime });
      trozos.current = [];
      if (blob.size) cb.current(a.id, { blob, url: URL.createObjectURL(blob), ext: EXT[a.mime] ?? "webm" }, !a.pedido);
    }
  }, []);

  const grabar = useCallback(
    async (id: string): Promise<string | null> => {
      if (actual.current) terminar(); // por si quedó algo colgado
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
        const r = new MediaRecorder(s, { mimeType: mime });
        trozos.current = [];
        r.ondataavailable = (e) => {
          if (e.data.size) trozos.current.push(e.data);
        };
        r.onstop = terminar;
        r.onerror = terminar;
        // Si el sistema corta el micrófono (pantalla bloqueada, llamada, etc.) se guarda lo grabado
        s.getAudioTracks().forEach((t) => (t.onended = () => (r.state !== "inactive" ? r.stop() : terminar())));
        stream.current = s;
        rec.current = r;
        actual.current = { id, mime, pedido: false };
        r.start(1000);
        setSegundos(0);
        setGrabandoEn(id);
        await pedirPantalla();
        return null;
      } catch {
        terminar();
        return "No se pudo usar el micrófono. Revisá que la app tenga permiso para usarlo.";
      }
    },
    [pedirPantalla, terminar],
  );

  const detener = useCallback(() => {
    const a = actual.current;
    if (a) a.pedido = true;
    const r = rec.current;
    if (r && r.state !== "inactive") {
      r.stop();
      setTimeout(() => actual.current === a && terminar(), 2000); // algunos celulares no avisan que terminó
    } else terminar();
  }, [terminar]);

  // Al volver a la app: si la grabación murió mientras estaba bloqueada, se guarda lo que haya;
  // si sigue viva, se vuelve a pedir que la pantalla no se apague.
  useEffect(() => {
    function alVolver() {
      if (document.visibilityState !== "visible") return resguardar();
      if (!actual.current) return;
      const r = rec.current;
      const vivo = r && r.state === "recording" && stream.current?.getAudioTracks().some((t) => t.readyState === "live");
      if (!vivo) {
        if (r && r.state !== "inactive") r.stop();
        else terminar();
      } else pedirPantalla();
    }
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [pedirPantalla, resguardar, terminar]);

  // Al salir de la pantalla se libera el micrófono
  useEffect(() => () => {
    resguardar();
    actual.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    lock.current?.release().catch(() => {});
  }, [resguardar]);

  return { grabandoEn, segundos, grabar, detener };
}
