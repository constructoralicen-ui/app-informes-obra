"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Ventana } from "@/components/presupuestos/Ventana";
import { bajar, obtenerPdf } from "@/lib/archivosWeb";

/** Lo máximo que Chrome deja compartir de una vez (también 50 MB). */
const MAX_ARCHIVOS = 10;
const MAX_BYTES = 45 * 1024 * 1024;

type Listo = { pdf: File; fotos: File[]; cartel: File | null; obra: string; titulo: string; copias: number; fallidas: number[] };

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

/**
 * Imagen con el nombre de la obra, para que viaje en el mismo envío que las fotos. No va como texto porque el iPhone, si hay
 * texto, descarta los archivos, y WhatsApp en Android hace lo mismo cuando el envío mezcla PDF y fotos.
 */
async function hacerCartel(obra: string, titulo: string): Promise<File | null> {
  const lienzo = document.createElement("canvas");
  lienzo.width = 1600;
  lienzo.height = 900;
  const c = lienzo.getContext("2d");
  if (!c) return null;
  c.fillStyle = "#15181f";
  c.fillRect(0, 0, 1600, 900);
  c.fillStyle = "#ffffff";
  c.textAlign = "center";
  c.textBaseline = "middle";
  // La letra más grande con la que el nombre entra en tres renglones
  let renglones: string[] = [];
  let alto = 150;
  for (; alto >= 50; alto -= 10) {
    c.font = `bold ${alto}px sans-serif`;
    renglones = [];
    for (const palabra of obra.split(/\s+/)) {
      const junto = [renglones.at(-1), palabra].filter(Boolean).join(" ");
      if (renglones.length && c.measureText(junto).width <= 1400) renglones[renglones.length - 1] = junto;
      else renglones.push(palabra);
    }
    if (renglones.length <= 3 && renglones.every((x) => c.measureText(x).width <= 1400)) break;
  }
  renglones.forEach((x, i) => c.fillText(x, 800, 420 + (i - (renglones.length - 1) / 2) * alto * 1.2, 1500));
  c.font = "44px sans-serif";
  c.fillStyle = "#b8bec9";
  c.fillText(titulo, 800, 790, 1500);
  const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", 0.9));
  const nombre = obra.normalize("NFD").replace(/[^\w ]+/g, "").trim().replace(/\s+/g, "-") || "obra";
  return blob && new File([blob], `${nombre}.jpg`, { type: "image/jpeg" });
}

const sePuede = (datos: ShareData) => typeof navigator !== "undefined" && !!navigator.canShare?.(datos);

/** Compartir un parte: el PDF y, aparte, sus fotos originales sueltas con el nombre de la obra (o todo junto, para un mail). Cada envío necesita su propio toque. */
export function CompartirConFotos({ informeId, onCerrar }: { informeId: string; onCerrar: () => void }) {
  const [avance, setAvance] = useState({ hechos: 0, total: 0 });
  const [listo, setListo] = useState<Listo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  // Mezcladas con el PDF, WhatsApp muestra las fotos como documentos para descargar: por defecto van en su propio envío
  const [separado, setSeparado] = useState(true);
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
      const cartel = obra ? await hacerCartel(obra, titulo) : null;
      setListo({ pdf, cartel, obra, titulo, copias, fotos: archivos.filter((a) => !!a), fallidas: archivos.flatMap((a, i) => (a ? [] : [i + 1])) });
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

  const de = (i: number, n: number) => (n > 1 ? ` (${i + 1} de ${n})` : "");
  // Separadas, las fotos son todas del mismo tipo: ahí Android sí deja mandar el nombre como texto junto con ellas
  const conTexto = separado && !!listo?.obra && /android/i.test(navigator.userAgent);
  const cartel = listo?.cartel ? [listo.cartel] : [];
  const envios: { nombre: string; archivos: File[]; texto?: string }[] = !listo
    ? []
    : separado
      ? [
          { nombre: "el PDF", archivos: [listo.pdf], texto: conTexto && !listo.fotos.length ? listo.obra : undefined },
          ...enEnvios([...listo.fotos, ...(conTexto ? [] : cartel)]).map((archivos, i, t) => ({
            nombre: `${listo.fotos.length ? "las fotos y el nombre" : "el nombre de la obra"}${de(i, t.length)}`,
            archivos,
            texto: conTexto && i === t.length - 1 ? listo.obra : undefined,
          })),
        ]
      : enEnvios([listo.pdf, ...listo.fotos, ...cartel]).map((archivos, i, t) => ({
          nombre: `${listo.fotos.length ? "PDF, fotos" : "PDF"}${listo.cartel ? (listo.fotos.length ? " y nombre" : " y nombre de la obra") : ""}${de(i, t.length)}`,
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
                <p className="text-sm text-slate-600">
                  {envios.length > 1
                    ? "Tocá los botones en orden y elegí en cada uno el mismo contacto."
                    : "Sale todo en un solo envío."}{" "}
                  {!conTexto && listo.cartel && `El nombre de la obra va como imagen, al final${listo.fotos.length ? " de las fotos" : ""}.`}
                </p>
                {envios.map((e, i) => (
                  <button key={`${separado}-${i}`} className="btn-primary w-full" onClick={() => compartir(`${separado}-${i}`, { files: e.archivos, title: listo.titulo, ...(e.texto && { text: e.texto }) })}>
                    {tilde(`${separado}-${i}`)}{envios.length > 1 ? `${i + 1}. ` : ""}Enviar {e.nombre}
                  </button>
                ))}
              </>
            ) : (
              <p className="text-sm text-slate-600">Este navegador no comparte archivos directamente: descargalos, adjuntalos y pegá el nombre de la obra.</p>
            )}
            <div className="flex flex-wrap gap-2">
              {comparte && listo.fotos.length > 0 && !separado && (
                <button className="btn-secondary" onClick={() => compartir("solo", { files: [listo.pdf], title: listo.titulo })}>{tilde("solo")}Solo el PDF</button>
              )}
              {comparte && listo.obra && (
                <button className="btn-secondary" onClick={() => compartir("obra", { text: listo.obra })}>{tilde("obra")}Nombre como mensaje</button>
              )}
              <button className={comparte ? "btn-secondary" : "btn-primary"} onClick={() => descargar([listo.pdf, ...listo.fotos])}>
                {tilde("descarga")}{listo.fotos.length ? `Descargar PDF y ${listo.fotos.length === 1 ? "la foto" : `${listo.fotos.length} fotos`}` : "Descargar PDF"}
              </button>
              {listo.obra && <button className="btn-secondary" onClick={() => copiar(listo.obra)}>{enviados.includes("copiado") ? "✓ Nombre copiado" : "Copiar nombre de la obra"}</button>}
            </div>
            {comparte && listo.fotos.length > 0 && (
              <button className="text-left text-sm text-celeste hover:underline" onClick={() => setSeparado(!separado)}>
                {separado ? "¿Es para un mail? Enviar todo junto en un solo envío" : "¿Es para WhatsApp? Enviar las fotos aparte, para que se vean sin descargarlas"}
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
