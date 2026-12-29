"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Ventana } from "@/components/presupuestos/Ventana";
import { bajar, obtenerPdf } from "@/lib/archivosWeb";

/** Lo máximo que Chrome deja compartir de una vez (también 50 MB). */
const MAX_ARCHIVOS = 10;
const MAX_BYTES = 45 * 1024 * 1024;

type Listo = { pdf: File; fotos: File[]; obra: string; titulo: string; copias: number; fallidas: number[] };

/** Reparte los archivos en envíos que el celular acepte. */
function enEnvios(archivos: File[]) {
  const envios: File[][] = [];
  let bytes = 0;
  for (const a of archivos) {
    const ultimo = envios.at(-1);
    if (ultimo && ultimo.length < MAX_ARCHIVOS && bytes + a.size <= MAX_BYTES) {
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

/** Compartir un parte: el PDF, sus fotos originales sueltas y después el nombre de la obra. Cada envío necesita su propio toque. */
export function CompartirConFotos({ informeId, onCerrar }: { informeId: string; onCerrar: () => void }) {
  const [avance, setAvance] = useState({ hechos: 0, total: 0 });
  const [listo, setListo] = useState<Listo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [separado, setSeparado] = useState(false);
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
      if (!(e instanceof DOMException && e.name === "AbortError")) setAviso("No se pudo compartir. Probá enviar por separado o descargar los archivos.");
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

  const envios = !listo
    ? []
    : separado
      ? [{ nombre: "el PDF", archivos: [listo.pdf] }, ...enEnvios(listo.fotos).map((archivos, i, t) => ({ nombre: `las fotos${t.length > 1 ? ` (${i + 1} de ${t.length})` : ""}`, archivos }))]
      : enEnvios([listo.pdf, ...listo.fotos]).map((archivos, i, t) => ({
          nombre: i ? `más fotos (${i + 1} de ${t.length})` : listo.fotos.length ? `PDF y fotos${t.length > 1 ? ` (1 de ${t.length})` : ""}` : "el PDF",
          archivos,
        }));
  const comparte = envios.length > 0 && envios.every((e) => sePuede({ files: e.archivos }));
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
                  <button key={`${separado}-${i}`} className="btn-primary w-full" onClick={() => compartir(`${separado}-${i}`, { files: e.archivos, title: listo.titulo })}>
                    {tilde(`${separado}-${i}`)}{i + 1}. Enviar {e.nombre}
                  </button>
                ))}
                {listo.obra && (
                  <button className="btn-primary w-full" onClick={() => compartir("obra", { text: listo.obra })}>
                    {tilde("obra")}{envios.length + 1}. Enviar el nombre: {listo.obra}
                  </button>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-600">Este navegador no comparte archivos directamente: descargalos, adjuntalos y pegá el nombre de la obra.</p>
            )}
            <div className="flex flex-wrap gap-2">
              {comparte && listo.fotos.length > 0 && !separado && (
                <button className="btn-secondary" onClick={() => compartir("solo", { files: [listo.pdf], title: listo.titulo })}>{tilde("solo")}Solo el PDF</button>
              )}
              <button className={comparte ? "btn-secondary" : "btn-primary"} onClick={() => descargar([listo.pdf, ...listo.fotos])}>
                {tilde("descarga")}{listo.fotos.length ? `Descargar PDF y ${listo.fotos.length === 1 ? "la foto" : `${listo.fotos.length} fotos`}` : "Descargar PDF"}
              </button>
              {listo.obra && <button className="btn-secondary" onClick={() => copiar(listo.obra)}>{enviados.includes("copiado") ? "✓ Nombre copiado" : "Copiar nombre de la obra"}</button>}
            </div>
            {comparte && listo.fotos.length > 0 && (
              <button className="text-left text-sm text-celeste hover:underline" onClick={() => setSeparado(!separado)}>
                {separado ? "Volver a enviar el PDF y las fotos juntos" : "¿No llega todo junto? Enviar el PDF y las fotos por separado"}
              </button>
            )}
            {aviso && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{aviso}</p>}
          </>
        )}
      </Ventana>
    </div>,
    document.body,
  );
}
