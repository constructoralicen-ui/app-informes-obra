"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Item = { id: string; tipo: "audio" | "foto"; archivo: Blob; nombre: string; url: string };

const EXT: Record<string, string> = {
  "audio/webm": "webm", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/ogg": "ogg",
  "audio/wav": "wav", "audio/x-m4a": "m4a", "audio/aac": "aac", "image/jpeg": "jpg",
};

/** Reduce la foto a 1600px de lado mayor en JPEG para subir rápido desde obra. */
async function comprimirFoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const escala = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((ok) => canvas.toBlob((b) => ok(b ?? file), "image/jpeg", 0.82));
}

export function CargaInforme({ obraId }: { obraId: string }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [notas, setNotas] = useState("");
  const [grabando, setGrabando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [estado, setEstado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const trozos = useRef<Blob[]>([]);

  useEffect(() => {
    if (!grabando) return;
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [grabando]);

  function agregar(tipo: Item["tipo"], archivo: Blob, nombre: string) {
    setItems((prev) => [...prev, { id: crypto.randomUUID(), tipo, archivo, nombre, url: URL.createObjectURL(archivo) }]);
  }

  async function iniciarGrabacion() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      trozos.current = [];
      rec.ondataavailable = (e) => e.data.size && trozos.current.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(trozos.current, { type: mime });
        agregar("audio", blob, `audio-${Date.now()}.${EXT[mime]}`);
      };
      rec.start();
      recorder.current = rec;
      setSegundos(0);
      setGrabando(true);
    } catch {
      setError("No se pudo acceder al micrófono. Revisá los permisos del navegador.");
    }
  }

  function detenerGrabacion() {
    recorder.current?.stop();
    setGrabando(false);
  }

  async function onFotos(files: FileList | null) {
    for (const f of Array.from(files ?? [])) agregar("foto", await comprimirFoto(f), `foto-${Date.now()}.jpg`);
  }

  function onAudios(files: FileList | null) {
    for (const f of Array.from(files ?? [])) agregar("audio", f, f.name);
  }

  async function generar() {
    setError(null);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return setError("Tu sesión expiró. Volvé a ingresar.");

    setEstado("Creando informe...");
    const { data: informe, error: e1 } = await supabase
      .from("informes")
      .insert({ obra_id: obraId, autor_id: user.id, notas: notas || null })
      .select("id")
      .single();
    if (e1 || !informe) {
      setEstado(null);
      return setError(e1?.message ?? "No se pudo crear el informe");
    }

    for (const [i, it] of items.entries()) {
      setEstado(`Subiendo archivo ${i + 1} de ${items.length}...`);
      const path = `${obraId}/${informe.id}/${it.id}-${it.nombre}`;
      const mime = it.archivo.type || "application/octet-stream";
      const { error: e2 } = await supabase.storage.from("evidencias").upload(path, it.archivo, { contentType: mime });
      if (e2) {
        setEstado(null);
        return setError(`Error subiendo ${it.nombre}: ${e2.message}`);
      }
      await supabase.from("archivos").insert({ informe_id: informe.id, tipo: it.tipo, storage_path: path, mime });
    }

    setEstado("La IA está transcribiendo y armando el informe. Puede tardar un par de minutos...");
    const res = await fetch(`/api/informes/${informe.id}/procesar`, { method: "POST" });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error ?? "Error al procesar. Podés reintentar desde el informe.");
    }
    router.push(`/informes/${informe.id}`);
  }

  const audios = items.filter((i) => i.tipo === "audio");
  const fotos = items.filter((i) => i.tipo === "foto");
  const ocupado = estado !== null;

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <h2 className="font-semibold">🎙️ Audios</h2>
        <div className="flex flex-wrap gap-2">
          {!grabando ? (
            <button className="btn-primary" onClick={iniciarGrabacion} disabled={ocupado}>● Grabar audio</button>
          ) : (
            <button className="btn bg-red-600 text-white" onClick={detenerGrabacion}>
              ■ Detener ({Math.floor(segundos / 60)}:{String(segundos % 60).padStart(2, "0")})
            </button>
          )}
          <label className="btn-secondary cursor-pointer">
            Subir audio
            <input type="file" accept="audio/*" multiple hidden onChange={(e) => onAudios(e.target.files)} />
          </label>
        </div>
        {audios.map((a) => (
          <div key={a.id} className="flex items-center gap-2">
            <audio controls src={a.url} className="h-10 flex-1" />
            <button className="text-sm text-red-600" onClick={() => setItems((p) => p.filter((x) => x.id !== a.id))}>Quitar</button>
          </div>
        ))}
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">📷 Fotos</h2>
        <div className="flex flex-wrap gap-2">
          <label className="btn-primary cursor-pointer">
            Sacar foto
            <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFotos(e.target.files)} />
          </label>
          <label className="btn-secondary cursor-pointer">
            Elegir de la galería
            <input type="file" accept="image/*" multiple hidden onChange={(e) => onFotos(e.target.files)} />
          </label>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {fotos.map((f, i) => (
            <div key={f.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.url} alt={`Foto ${i + 1}`} className="aspect-square w-full rounded-lg object-cover" />
              <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 text-xs text-white">{i + 1}</span>
              <button
                className="absolute right-1 top-1 rounded bg-white/90 px-1.5 text-xs text-red-600"
                onClick={() => setItems((p) => p.filter((x) => x.id !== f.id))}
              >✕</button>
            </div>
          ))}
        </div>
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">📝 Notas (opcional)</h2>
        <textarea className="input min-h-24" value={notas} onChange={(e) => setNotas(e.target.value)}
          placeholder="Algo que quieras agregar por escrito..." />
      </section>

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {estado && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{estado}</p>}

      <button
        className="btn-primary w-full py-4 text-base"
        disabled={ocupado || grabando || (!items.length && !notas.trim())}
        onClick={generar}
      >
        ✨ Generar informe y tareas
      </button>
    </div>
  );
}
