"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { borrarRespaldo, guardarRespaldo, huella, leerRespaldo, type Respaldo } from "./respaldo";

/** El navegador pregunta antes de cerrar o recargar. En iPhone y al deslizar la app para cerrarla, no lo permite. */
export function useAvisoAlCerrar(activo: boolean) {
  useEffect(() => {
    if (!activo) return;
    const aviso = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [activo]);
}

/**
 * Conserva en este dispositivo algo que se guarda recién al tocar un botón. `valor` null: no hay nada sin guardar.
 * Al volver a la pantalla llama a `restaurar` con lo que había quedado.
 */
export function useBorrador<T>(clave: string | null, valor: T | null, restaurar: (valor: T) => void) {
  const [leida, setLeida] = useState<string | null>(null);
  const alRestaurar = useRef(restaurar);
  useEffect(() => {
    alRestaurar.current = restaurar;
  });
  useEffect(() => {
    if (!clave) return;
    let vigente = true;
    queueMicrotask(() => {
      if (!vigente) return;
      const r = leerRespaldo<T>(clave);
      if (r) alRestaurar.current(r.datos);
      setLeida(clave);
    });
    return () => {
      vigente = false;
    };
  }, [clave]);
  const texto = valor == null ? null : JSON.stringify(valor);
  useEffect(() => {
    if (!clave || leida !== clave) return;
    if (texto == null) borrarRespaldo(clave);
    else guardarRespaldo(clave, JSON.parse(texto));
  }, [clave, leida, texto]);
  useAvisoAlCerrar(texto != null);
}

type Resultado = { ok: boolean; mensaje?: string; guardado?: string };

/** Lo último guardado en esta visita: con "atrás", el navegador muestra la pantalla como estaba antes de guardarlo. */
const recientes = new Map<string, { datos: unknown; version: string }>();
const ms = (v: string | null | undefined) => (v ? Date.parse(v) : 0);

/**
 * Guardado automático en la base al dejar de escribir, con una copia en este dispositivo hasta que se confirma.
 * Si la pantalla se cierra antes, al volver se recupera; si mientras tanto se guardó otra versión, se pregunta.
 */
export function useAutoguardado<T>({ clave, datos, version, activo, pausado = false, guardar, restaurar }: {
  clave: string;
  datos: T;
  /** updated_at de lo que vino de la base. */
  version: string;
  activo: boolean;
  /** Hay otra acción en curso: no se guarda solo hasta que termine. */
  pausado?: boolean;
  guardar: (datos: T) => Promise<Resultado>;
  restaurar: (datos: T) => void;
}) {
  const foto = useMemo(() => JSON.stringify(datos), [datos]);
  const [guardado, setGuardado] = useState<{ foto: string; hora: string | null }>(() => ({ foto, hora: null }));
  const [error, setError] = useState<{ foto: string; texto: string; n: number } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [recuperado, setRecuperado] = useState(false);
  /** Copia hecha sobre una versión que ya no es la de la base: decide el usuario. */
  const [rescate, setRescate] = useState<Respaldo<T> | null>(null);
  const [leido, setLeido] = useState(false);
  const pendiente = activo && foto !== guardado.foto;

  const actual = useRef({ foto, datos, guardar, restaurar, activo });
  const guardada = useRef(foto);
  const base = useRef(version);
  const enCurso = useRef<Promise<boolean> | null>(null);
  useEffect(() => {
    actual.current = { foto, datos, guardar, restaurar, activo };
  });

  /** Guarda ahora lo que falte. Devuelve si quedó todo guardado. */
  const guardarYa = useCallback(async (): Promise<boolean> => {
    while (enCurso.current) await enCurso.current;
    const { foto, datos, guardar, activo } = actual.current;
    if (!activo || foto === guardada.current) return true;
    const envio = (async () => {
      setGuardando(true);
      const r = await guardar(datos).catch((): Resultado => ({ ok: false, mensaje: "revisá la conexión o volvé a ingresar" }));
      if (!r.ok || !r.guardado) {
        setError((e) => ({ foto, texto: `No se pudo guardar: ${r.mensaje ?? "error"}. Lo cargado queda en este dispositivo.`, n: (e?.n ?? 0) + 1 }));
        return false;
      }
      guardada.current = foto;
      base.current = r.guardado;
      recientes.set(clave, { datos, version: r.guardado });
      // Lo que se escribió mientras se guardaba sigue pendiente, ahora sobre la versión nueva
      if (actual.current.foto === foto) borrarRespaldo(clave);
      else guardarRespaldo(clave, actual.current.datos, r.guardado);
      setGuardado({ foto, hora: new Date(r.guardado).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }) });
      setError(null);
      return true;
    })();
    enCurso.current = envio;
    try {
      return await envio;
    } finally {
      enCurso.current = null;
      setGuardando(false);
    }
  }, [clave]);

  // Al abrir: recuperar lo que quedó sin guardar
  useEffect(() => {
    let vigente = true;
    queueMicrotask(() => {
      if (!vigente) return;
      const { activo, datos, restaurar } = actual.current;
      if (activo) {
        const copia = leerRespaldo<T>(clave);
        const ultima = recientes.get(clave) as { datos: T; version: string } | undefined;
        const nueva = ultima && ms(ultima.version) > ms(version) ? ultima : null;
        if (nueva) {
          restaurar(nueva.datos);
          guardada.current = JSON.stringify(nueva.datos);
          base.current = nueva.version;
          setGuardado({ foto: guardada.current, hora: null });
        }
        if (copia && huella(copia.datos) !== huella(nueva?.datos ?? datos)) {
          if (ms(copia.base) === ms(base.current)) {
            restaurar(copia.datos);
            setRecuperado(true);
          } else setRescate(copia);
        } else if (copia) borrarRespaldo(clave);
      }
      setLeido(true);
    });
    return () => {
      vigente = false;
    };
    // Solo al entrar: después manda lo que está en pantalla
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  // Copia en el dispositivo, en cada cambio
  useEffect(() => {
    if (!leido || rescate || !activo) return;
    if (pendiente) guardarRespaldo(clave, datos, base.current);
    else borrarRespaldo(clave);
  }, [clave, datos, pendiente, leido, rescate, activo]);

  // A la base, al dejar de escribir. Si falló, se reintenta solo.
  const reintento = error?.foto === foto ? error.n : 0;
  useEffect(() => {
    if (!pendiente || pausado) return;
    const t = setTimeout(guardarYa, reintento ? 15000 : 1000);
    return () => clearTimeout(t);
  }, [pendiente, foto, pausado, reintento, guardarYa]);
  useEffect(() => {
    if (!pendiente || pausado) return;
    const alOcultar = () => document.visibilityState === "hidden" && guardarYa();
    document.addEventListener("visibilitychange", alOcultar);
    window.addEventListener("online", guardarYa);
    return () => {
      document.removeEventListener("visibilitychange", alOcultar);
      window.removeEventListener("online", guardarYa);
    };
  }, [pendiente, pausado, guardarYa]);
  // Al pasar a otra pantalla de la app
  useEffect(() => () => void guardarYa(), [guardarYa]);
  useAvisoAlCerrar(pendiente);

  const falla = pendiente && error ? error.texto : null;
  return {
    pendiente,
    guardando,
    falla,
    estado: guardando ? "Guardando…" : falla ?? (pendiente ? "Cambios sin guardar…" : guardado.hora ? `Guardado ${guardado.hora}` : "Guardado"),
    guardarYa,
    recuperado,
    rescate: rescate && {
      hora: rescate.hora,
      usar: () => {
        restaurar(rescate.datos);
        setRescate(null);
      },
      descartar: () => {
        borrarRespaldo(clave);
        setRescate(null);
      },
    },
  };
}
