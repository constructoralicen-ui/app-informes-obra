"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { EXT, comprimirFoto } from "@/lib/medios";

type Medio = { blob: Blob; url: string; ext: string };
type Par = { id: string; foto?: Medio; audio?: Medio };

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * Carga rápida para el celular: cada foto lleva su propio audio.
 * Al subir, foto y audio comparten el prefijo "pNN-" para que la IA sepa qué audio explica qué foto.
 */
export function CapturaRapida({ obras }: { obras: { id: string; nombre: string }[] }) {
  const router = useRouter();
  const [obraId, setObraId] = useState("");
  const [pares, setPares] = useState<Par[]>([]);
  const [notas, setNotas] = useState("");
  const [grabandoEn, setGrabandoEn] = useState<string | null>(null);
  const [segundos, setSegundos] = useState(0);
  const [estado, setEstado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const trozos = useRef<Blob[]>([]);

  // Recordar la última obra usada en este celular
  useEffect(() => {
    const ultima = localStorage.getItem("ultima-obra");
    const valida = obras.find((o) => o.id === ultima)?.id ?? (obras.length === 1 ? obras[0].id : "");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setObraId(valida);
  }, [obras]);

  useEffect(() => {
    if (!grabandoEn) return;
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [grabandoEn]);

  function elegirObra(id: string) {
    setObraId(id);
    localStorage.setItem("ultima-obra", id);
  }

  async function agregarFotos(files: FileList | null) {
    setError(null);
    const nuevos: Par[] = [];
    for (const f of Array.from(files ?? [])) {
      const blob = await comprimirFoto(f);
      nuevos.push({ id: crypto.randomUUID(), foto: { blob, url: URL.createObjectURL(blob), ext: "jpg" } });
    }
    setPares((p) => [...p, ...nuevos]);
  }

  async function grabar(parId: string) {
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
        const audio = { blob, url: URL.createObjectURL(blob), ext: EXT[mime] ?? "webm" };
        setPares((p) => (p.some((x) => x.id === parId) ? p.map((x) => (x.id === parId ? { ...x, audio } : x)) : [...p, { id: parId, audio }]));
      };
      rec.start();
      recorder.current = rec;
      setSegundos(0);
      setGrabandoEn(parId);
    } catch {
      setError("No se pudo usar el micrófono. Revisá que la app tenga permiso para usarlo.");
    }
  }

  function detener() {
    recorder.current?.stop();
    setGrabandoEn(null);
  }

  function quitar(id: string, que: "foto" | "audio" | "todo") {
    setPares((p) =>
      p
        .map((x) => (x.id !== id ? x : que === "todo" ? null : { ...x, [que]: undefined }))
        .filter((x): x is Par => !!x && (!!x.foto || !!x.audio)),
    );
  }

  async function generar() {
    setError(null);
    if (!obraId) return setError("Elegí la obra primero.");
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return setError("Tu sesión expiró. Volvé a ingresar.");

    setEstado("Creando informe...");
    const { data: informe, error: e1 } = await supabase
      .from("informes")
      .insert({ obra_id: obraId, autor_id: user.id, notas: notas.trim() || null })
      .select("id")
      .single();
    if (e1 || !informe) {
      setEstado(null);
      return setError(e1?.message ?? "No se pudo crear el informe");
    }

    const archivos = pares.flatMap((p, i) => {
      const n = `p${String(i + 1).padStart(2, "0")}`;
      return [
        p.foto && { tipo: "foto" as const, medio: p.foto, nombre: `${n}-foto.${p.foto.ext}` },
        p.audio && { tipo: "audio" as const, medio: p.audio, nombre: `${n}-audio.${p.audio.ext}` },
      ].filter((x) => !!x);
    });

    for (const [i, a] of archivos.entries()) {
      setEstado(`Subiendo ${i + 1} de ${archivos.length}...`);
      const path = `${obraId}/${informe.id}/${a.nombre}`;
      const mime = a.medio.blob.type || "application/octet-stream";
      const { error: e2 } = await supabase.storage.from("evidencias").upload(path, a.medio.blob, { contentType: mime });
      if (e2) {
        setEstado(null);
        return setError(`Error subiendo ${a.nombre}: ${e2.message}. Revisá la señal y probá de nuevo.`);
      }
      await supabase.from("archivos").insert({ informe_id: informe.id, tipo: a.tipo, storage_path: path, mime });
    }

    setEstado("La IA está armando el informe. Puede tardar un par de minutos, no cierres la app...");
    const res = await fetch(`/api/informes/${informe.id}/procesar`, { method: "POST" });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error ?? "Error al procesar. Podés reintentar desde el informe.");
    }
    router.push(`/informes/${informe.id}`);
  }

  const ocupado = estado !== null;
  const grabando = grabandoEn !== null;
  const cantFotos = pares.filter((p) => p.foto).length;
  const grabandoSuelto = grabando && !pares.some((p) => p.id === grabandoEn);

  if (!obras.length) {
    return <div className="card text-slate-600">No tenés obras asignadas. Pedile al administrador que te sume.</div>;
  }

  return (
    <div className="space-y-4 pb-28">
      <label className="block space-y-1">
        <span className="text-sm font-medium text-slate-600">Obra</span>
        <select className="input text-base" value={obraId} onChange={(e) => elegirObra(e.target.value)} disabled={ocupado}>
          <option value="">Elegí la obra...</option>
          {obras.map((o) => (
            <option key={o.id} value={o.id}>{o.nombre}</option>
          ))}
        </select>
      </label>

      {pares.map((p, i) => (
        <div key={p.id} className="card space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold">{p.foto ? `Foto ${pares.slice(0, i + 1).filter((x) => x.foto).length}` : "Audio general"}</span>
            <button className="text-sm text-red-600" onClick={() => quitar(p.id, "todo")} disabled={ocupado || grabando}>Quitar</button>
          </div>
          {p.foto && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.foto.url} alt="" className="max-h-72 w-full rounded-lg object-cover" />
          )}
          {p.audio ? (
            <div className="flex items-center gap-2">
              <audio controls src={p.audio.url} className="h-10 flex-1" />
              {p.foto && (
                <button className="text-sm text-slate-500" onClick={() => quitar(p.id, "audio")} disabled={ocupado || grabando}>Regrabar</button>
              )}
            </div>
          ) : grabandoEn === p.id ? (
            <button className="btn w-full animate-pulse bg-red-600 py-4 text-base text-white" onClick={detener}>
              ■ Terminar audio ({fmt(segundos)})
            </button>
          ) : (
            <button className="btn-primary w-full py-4 text-base" onClick={() => grabar(p.id)} disabled={ocupado || grabando}>
              🎙️ Grabar audio de esta foto
            </button>
          )}
        </div>
      ))}

      {grabandoSuelto && (
        <button className="btn w-full animate-pulse bg-red-600 py-4 text-base text-white" onClick={detener}>
          ■ Terminar audio ({fmt(segundos)})
        </button>
      )}

      <div className="grid grid-cols-2 gap-2">
        <label className={`btn-primary col-span-2 cursor-pointer py-5 text-lg ${ocupado || grabando ? "pointer-events-none opacity-50" : ""}`}>
          📷 Sacar foto
          <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { agregarFotos(e.target.files); e.target.value = ""; }} />
        </label>
        <label className={`btn-secondary cursor-pointer ${ocupado || grabando ? "pointer-events-none opacity-50" : ""}`}>
          🖼️ De la galería
          <input type="file" accept="image/*" multiple hidden onChange={(e) => { agregarFotos(e.target.files); e.target.value = ""; }} />
        </label>
        <button className="btn-secondary" onClick={() => grabar(crypto.randomUUID())} disabled={ocupado || grabando}>
          🎙️ Audio sin foto
        </button>
      </div>

      <details className="card">
        <summary className="cursor-pointer text-sm font-medium text-slate-600">📝 Agregar nota escrita (opcional)</summary>
        <textarea className="input mt-2 min-h-20" value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Algo que quieras agregar por escrito..." />
      </details>

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {estado && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{estado}</p>}

      <div className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white/95 p-3 backdrop-blur">
        <button
          className="btn-primary mx-auto block w-full max-w-xl py-4 text-base"
          disabled={ocupado || grabando || !obraId || (!pares.length && !notas.trim())}
          onClick={generar}
        >
          ✨ Generar informe{cantFotos ? ` (${cantFotos} ${cantFotos === 1 ? "foto" : "fotos"})` : ""}
        </button>
      </div>
    </div>
  );
}
