"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Ventana } from "@/components/presupuestos/Ventana";
import { bajar, obtenerPdf } from "@/lib/archivosWeb";

/** Lo máximo que Chrome deja compartir de una vez (también 50 MB). Safari no tiene ese tope: ahí se cuida el de WhatsApp, 30 fotos. */
const maxArchivos = (archivos: File[]) => (/iphone|ipad/i.test(navigator.userAgent) && sePuede({ files: archivos.slice(0, 30) }) ? 30 : 10);
const MAX_BYTES = 45 * 1024 * 1024;

type Listo = { pdf: File; fotos: File[]; obra: string; titulo: string; copias: number; fallidas: number[] };

/** Reparte los archivos en envíos que el celular acepte. */
function enEnvios(archivos: File[]) {
  const envios: File[][] = [];
  let bytes = 0;
  const max = maxArchivos(archivos);
  for (const a of archivos) {
    const ultimo = envios.at(-1);
    if (ultimo && ultimo.length < max && bytes + a.size <= MAX_BYTES) {
      ultimo.push(a);
      bytes += a.size;
    } else {
      envios.push([a]);
      bytes = a.size;
    }
  }
  return envios;
}

const sePuede = (datos: ShareData) => typeof navigator !== "undefined" && !!navigator.canShare?.(datos);

/**
 * Compartir un parte en el orden que pidió Licen: el PDF, las fotos originales y el nombre de la obra como texto. Van por separado
 * porque WhatsApp muestra como documentos las fotos que llegan junto con un PDF, y el iPhone descarta los archivos si hay texto.
 */
export function CompartirConFotos({ informeId, onCerrar }: { informeId: string; onCerrar: () => void }) {
  const [avance, setAvance] = useState({ hechos: 0, total: 0 });
  const [listo, setListo] = useState<Listo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [enviados, setEnviados] = useState<string[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);

  // Se prepara todo al abrir: el celular solo deja compartir enseguida después de un toque
  useEffect(() => {
    const corte = new AbortController();
    const { signal } = corte;
    (async () => {
      const res = await fetch(`/api/informes/${informeId}/fotos`, { signal });
      if (!res.ok) throw new Error("No se pudieron leer las fotos del parte.");
      const { obra, titulo, fotos } = (await res.json()) as { obra: string; titulo: string; fotos: { id: string; nombre: string }[] };
      const total = fotos.length + 1;
      setAvance({ hechos: 0, total });
      const contar = () => setAvance((a) => ({ ...a, hechos: a.hechos + 1 }));
      const archivos: (File | null)[] = fotos.map(() => null);
      let copias = 0;
      const cola = fotos.map((f, i) => ({ ...f, i }));
      const bajarFotos = async () => {
        for (let f = cola.shift(); f; f = cola.shift()) {
          try {
            const r = await fetch(`/api/informes/${informeId}/fotos/${f.id}`, { signal });
            if (!r.ok) throw new Error();
            const blob = await r.blob();
            const ext = blob.type === "image/jpeg" ? "jpg" : (blob.type.split("/")[1] ?? "jpg");
            archivos[f.i] = new File([blob], `${f.nombre}.${ext}`, { type: blob.type || "image/jpeg" });
            if (r.headers.get("X-Copia")) copias++;
          } catch (e) {
            if (signal.aborted) throw e;
          }
          contar();
        }
      };
      const [pdf] = await Promise.all([obtenerPdf(`/api/informes/${informeId}/pdf`, signal).finally(contar), ...Array.from({ length: 4 }, bajarFotos)]);
      setListo({ pdf, obra, titulo, copias, fotos: archivos.filter((a) => !!a), fallidas: archivos.flatMap((a, i) => (a ? [] : [i + 1])) });
    })().catch((e) => {
      if (!signal.aborted) setError(e instanceof Error ? e.message : "No se pudo preparar.");
      corte.abort();
    });
    return () => corte.abort();
  }, [informeId, intento]);

  function reintentar() {
    setError(null);
    setListo(null);
    setEnviados([]);
    setIntento((n) => n + 1);
  }

  const hecho = (clave: string) => setEnviados((e) => (e.includes(clave) ? e : [...e, clave]));

  async function compartir(clave: string, datos: ShareData) {
    setAviso(null);
    try {
      await navigator.share(datos);
      hecho(clave);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setAviso("No se pudo compartir. Probá de nuevo.");
    }
  }

  async function copiar(texto: string) {
    setAviso(null);
    try {
      await navigator.clipboard.writeText(texto);
      hecho("copiado");
    } catch {
      setAviso(`No se pudo copiar. El nombre es: ${texto}`);
    }
  }

  async function descargar(archivos: File[]) {
    // Con una pausa entre uno y otro: si salen todos juntos, el navegador descarta algunos
    for (const a of archivos) {
      bajar(a);
      await new Promise((r) => setTimeout(r, 350));
    }
    hecho("descarga");
  }

  const envios: { nombre: string; datos: ShareData }[] = !listo
    ? []
    : [
        { nombre: "el parte en PDF", datos: { files: [listo.pdf], title: listo.titulo } },
        ...enEnvios(listo.fotos).map((files, i, t) => ({
          nombre: `${listo.fotos.length === 1 ? "la foto" : "las fotos"}${t.length > 1 ? ` (${i + 1} de ${t.length})` : ""}`,
          datos: { files },
        })),
        ...(listo.obra ? [{ nombre: "el nombre de la obra", datos: { text: listo.obra } }] : []),
      ];
  const comparte = envios.length > 0 && envios.every((e) => sePuede(e.datos));
  const tilde = (clave: string) => (enviados.includes(clave) ? "✓ " : "");

  return createPortal(
    // Está fuera de la lista en la página, pero React igual le avisa los toques: no tienen que abrir ni cerrar nada
    <div onClick={(e) => e.stopPropagation()}>
      <Ventana titulo="Compartir parte" onCerrar={onCerrar}>
        {error ? (
          <div className="space-y-3">
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>
            <button className="btn-secondary" onClick={reintentar}>Probar de nuevo</button>
          </div>
        ) : !listo ? (
          <p role="status" className="text-sm text-slate-600">
            Preparando el PDF y las fotos originales{avance.total ? ` (${avance.hechos} de ${avance.total})` : ""}...
          </p>
        ) : (
          <>
            {listo.fallidas.length > 0 && (
              <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                No se pudieron leer estas fotos y no se van a enviar: {listo.fallidas.join(", ")}.{" "}
                <button className="font-semibold underline" onClick={reintentar}>Probar de nuevo</button>
              </p>
            )}
            {listo.copias > 0 && (
              <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                Google no respondió para {listo.copias === 1 ? "una foto: va la copia más chica" : `${listo.copias} fotos: van las copias más chicas`} que guarda la app.{" "}
                <button className="font-semibold underline" onClick={reintentar}>Probar de nuevo</button>
              </p>
            )}
            {comparte ? (
              <>
                <p className="text-sm text-slate-600">Tocá los botones en orden y elegí en cada uno el mismo contacto.</p>
                {envios.map((e, i) => (
                  <button key={i} className="btn-primary w-full" onClick={() => compartir(String(i), e.datos)}>
                    {tilde(String(i))}{i + 1}. Enviar {e.nombre}
                  </button>
                ))}
              </>
            ) : (
              <>
                <p className="text-sm text-slate-600">Este navegador no comparte archivos directamente: descargalos, adjuntalos y pegá el nombre de la obra.</p>
                <div className="flex flex-wrap gap-2">
                  <button className="btn-primary" onClick={() => descargar([listo.pdf, ...listo.fotos])}>
                    {tilde("descarga")}{listo.fotos.length ? `Descargar PDF y ${listo.fotos.length === 1 ? "la foto" : `${listo.fotos.length} fotos`}` : "Descargar PDF"}
                  </button>
                  {listo.obra && <button className="btn-secondary" onClick={() => copiar(listo.obra)}>{enviados.includes("copiado") ? "✓ Nombre copiado" : "Copiar nombre de la obra"}</button>}
                </div>
              </>
            )}
            {aviso && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{aviso}</p>}
          </>
        )}
      </Ventana>
    </div>,
    document.body,
  );
}
