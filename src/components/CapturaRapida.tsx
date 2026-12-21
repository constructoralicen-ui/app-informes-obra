"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { EXT, comprimirFoto } from "@/lib/medios";
import { useGrabadora } from "@/lib/useGrabadora";
import { guardarBorrador, leerBorrador } from "@/lib/borrador";
import { TIPOS, type TipoInforme } from "@/lib/tipoInforme";

type Medio = { blob: Blob; url: string; ext: string };
/** Una foto con su audio. "mas" = audios que se siguieron grabando después (por ejemplo si se cortó). */
type Par = { id: string; foto?: Medio; audio?: Medio; mas?: Medio[] };

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * Carga rápida para el celular: cada foto lleva su propio audio.
 * Informe de visita: todo lo que se manda junto es una "tanda"; cada foto (con su audio) es un informe
 * dentro de la tanda, se procesa en segundo plano y va solo a ClickUp.
 * Parte semanal: todas las fotos y audios forman un solo parte.
 * Lo que no se envió queda guardado en el celular.
 */
export function CapturaRapida({ obras, tipoInicial }: { obras: { id: string; nombre: string }[]; tipoInicial: TipoInforme }) {
  const router = useRouter();
  const [obraId, setObraId] = useState("");
  const [tipo, setTipo] = useState<TipoInforme>(tipoInicial);
  const [pares, setPares] = useState<Par[]>([]);
  const [notas, setNotas] = useState("");
  const [estado, setEstado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const { grabandoEn, segundos, grabar: empezar, detener } = useGrabadora((id, audio, cortado) => {
    agregarAudio(id, audio);
    if (cortado) setAviso("La grabación se cortó (seguramente se bloqueó la pantalla). Se guardó lo grabado hasta ahí: tocá \"Seguir grabando\" para continuar.");
  });

  // Recordar la última obra usada en este celular
  useEffect(() => {
    const ultima = localStorage.getItem("ultima-obra");
    const valida = obras.find((o) => o.id === ultima)?.id ?? (obras.length === 1 ? obras[0].id : "");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setObraId(valida);
  }, [obras]);

  // Recuperar lo que quedó cargado y sin enviar
  const cargado = useRef(false);
  useEffect(() => {
    leerBorrador().then((b) => {
      if (b) {
        setPares(b.pares.map((p) => ({
          id: p.id,
          foto: p.foto && { ...p.foto, url: URL.createObjectURL(p.foto.blob) },
          audio: p.audio && { ...p.audio, url: URL.createObjectURL(p.audio.blob) },
          mas: p.mas?.map((m) => ({ ...m, url: URL.createObjectURL(m.blob) })),
        })));
        setNotas(b.notas ?? "");
      }
      cargado.current = true;
    });
  }, []);

  // Guardar en el celular cada cambio
  useEffect(() => {
    if (!cargado.current) return;
    const sinUrl = (m?: Medio) => m && { blob: m.blob, ext: m.ext };
    guardarBorrador({
      pares: pares.map((p) => ({ id: p.id, foto: sinUrl(p.foto), audio: sinUrl(p.audio), mas: p.mas?.map((m) => ({ blob: m.blob, ext: m.ext })) })),
      notas,
    });
  }, [pares, notas]);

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

  /** Primer audio de la foto, o uno más si ya tenía (seguir grabando). */
  function agregarAudio(parId: string, audio: Medio) {
    setPares((p) =>
      p.some((x) => x.id === parId)
        ? p.map((x) => (x.id !== parId ? x : x.audio ? { ...x, mas: [...(x.mas ?? []), audio] } : { ...x, audio }))
        : [...p, { id: parId, audio }],
    );
  }

  async function grabar(parId: string) {
    setError(null);
    setAviso(null);
    const e = await empezar(parId);
    if (e) setError(e);
  }

  /** Usa un audio ya guardado en el celular (por ejemplo uno de WhatsApp) para esa foto. */
  function elegirAudio(parId: string, f: File | undefined) {
    if (!f) return;
    let ext = (f.name.split(".").pop() ?? "").toLowerCase();
    let tipo = f.type;
    if (ext === "opus" || tipo === "audio/opus") { ext = "ogg"; tipo = "audio/ogg"; } // audios de WhatsApp
    if (!ext || ext.length > 5) ext = EXT[tipo] ?? "m4a";
    if (!tipo) tipo = ext === "mp3" ? "audio/mpeg" : ext === "ogg" ? "audio/ogg" : ext === "wav" ? "audio/wav" : "audio/mp4";
    const blob = new Blob([f], { type: tipo });
    agregarAudio(parId, { blob, url: URL.createObjectURL(blob), ext });
  }

  function quitar(id: string, que: "foto" | "audio" | "todo") {
    setPares((p) =>
      p
        .map((x) => (x.id !== id ? x : que === "todo" ? null : que === "audio" ? { ...x, audio: undefined, mas: undefined } : { ...x, foto: undefined }))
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

    // Parte semanal: todo junto en un solo parte
    if (tipo === "semanal") {
      setEstado("Subiendo el parte...");
      try {
        await subirInforme(pares, notas.trim() || null, null, null);
        setPares([]);
        setNotas("");
      } catch (e) {
        setEstado(null);
        return setError(`No se pudo subir (${e instanceof Error ? e.message : "error"}). Quedó guardado acá: revisá la señal y tocá Generar de nuevo.`);
      }
      setEstado(null);
      return router.push(`/obras/${obraId}?ver=semanal`);
    }

    // Informe de visita: una tanda con un informe por foto (con su audio). La nota escrita va como uno más.
    const tandaId = crypto.randomUUID();
    const { error: et } = await supabase.from("tandas").insert({ id: tandaId, obra_id: obraId });
    if (et) return setError(`No se pudo empezar la carga (${et.message}). Revisá la señal y probá de nuevo.`);
    let nFoto = 0;
    let nAudio = 0;
    const trabajos: { par?: Par; notas?: string; orden: number }[] = pares.map((par) => ({ par, orden: par.foto ? ++nFoto : ++nAudio }));
    if (notas.trim()) trabajos.push({ notas: notas.trim(), orden: 1 });
    let hechos = 0;
    const fallas: string[] = [];
    setEstado(`Subiendo 0 de ${trabajos.length}...`);

    async function subirInforme(lista: Par[], nota: string | null, tanda: string | null, orden: number | null) {
      const { data: informe, error: e1 } = await supabase
        .from("informes")
        .insert({ obra_id: obraId, autor_id: user!.id, notas: nota, tipo, tanda_id: tanda, tanda_orden: orden })
        .select("id")
        .single();
      if (e1 || !informe) throw new Error(e1?.message ?? "No se pudo crear el informe");
      // Cada foto y su audio comparten el prefijo "pNN-" para que la IA sepa qué audio explica qué foto
      const archivos = lista.flatMap((p, i) => {
        const n = String(i + 1).padStart(2, "0");
        return [
          p.foto && { tipo: "foto" as const, medio: p.foto, nombre: `p${n}-foto.${p.foto.ext}` },
          p.audio && { tipo: "audio" as const, medio: p.audio, nombre: `p${n}-audio.${p.audio.ext}` },
          ...(p.mas ?? []).map((m, j) => ({ tipo: "audio" as const, medio: m, nombre: `p${n}-audio-${j + 2}.${m.ext}` })),
        ].filter((x) => !!x);
      });
      for (const a of archivos) {
        const path = `${obraId}/${informe.id}/${a.nombre}`;
        const mime = a.medio.blob.type || "application/octet-stream";
        const { error: e2 } = await supabase.storage.from("evidencias").upload(path, a.medio.blob, { contentType: mime });
        if (e2) {
          await supabase.from("informes").delete().eq("id", informe.id);
          throw new Error(e2.message);
        }
        await supabase.from("archivos").insert({ informe_id: informe.id, tipo: a.tipo, storage_path: path, mime });
      }
      // Procesa en segundo plano: la respuesta llega enseguida
      await fetch(`/api/informes/${informe.id}/procesar?fondo=1`, { method: "POST" });
    }

    async function subirUno(t: { par?: Par; notas?: string; orden: number }) {
      await subirInforme(t.par ? [t.par] : [], t.notas ?? null, tandaId, t.orden);
      // Ya enviado: se saca de lo pendiente en el celular
      if (t.par) setPares((p) => p.filter((x) => x.id !== t.par!.id));
      else setNotas("");
    }

    // De a 3 a la vez para no saturar la señal
    const cola = [...trabajos];
    await Promise.all(
      Array.from({ length: Math.min(3, cola.length) }, async () => {
        for (let t = cola.shift(); t; t = cola.shift()) {
          try {
            await subirUno(t);
          } catch (e) {
            fallas.push(e instanceof Error ? e.message : "error");
          }
          hechos++;
          setEstado(`Subiendo ${hechos} de ${trabajos.length}...`);
        }
      }),
    );

    setEstado(null);
    if (fallas.length) {
      return setError(
        `No se pudieron subir ${fallas.length} de ${trabajos.length} (${fallas[0]}). Quedaron guardados acá: revisá la señal y tocá Generar de nuevo.`,
      );
    }
    router.push(`/obras/${obraId}`);
  }

  const ocupado = estado !== null;
  const grabando = grabandoEn !== null;
  const fotosTanda = pares.filter((p) => p.foto).length;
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

      <div className="grid grid-cols-2 gap-2">
        {(["visita", "semanal"] as const).map((tp) => (
          <button
            key={tp}
            type="button"
            onClick={() => setTipo(tp)}
            disabled={ocupado}
            className={`btn py-3 ${tipo === tp ? TIPOS[tp].boton : "btn-secondary"}`}
          >
            {TIPOS[tp].nombre}
          </button>
        ))}
      </div>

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
            <div className="space-y-2">
              {[p.audio, ...(p.mas ?? [])].map((a, j) => (
                <div key={j} className="flex items-center gap-2">
                  <audio controls src={a.url} className="h-10 flex-1" />
                  {j === 0 && p.foto && (
                    <button className="text-sm text-slate-500" onClick={() => quitar(p.id, "audio")} disabled={ocupado || grabando}>Borrar audio</button>
                  )}
                </div>
              ))}
              {grabandoEn === p.id ? (
                <button className="btn w-full animate-pulse bg-red-600 py-4 text-base text-white" onClick={detener}>
                  ■ Terminar audio ({fmt(segundos)})
                </button>
              ) : (
                <button className="btn-secondary w-full" onClick={() => grabar(p.id)} disabled={ocupado || grabando}>
                  🎙️ Seguir grabando
                </button>
              )}
            </div>
          ) : grabandoEn === p.id ? (
            <button className="btn w-full animate-pulse bg-red-600 py-4 text-base text-white" onClick={detener}>
              ■ Terminar audio ({fmt(segundos)})
            </button>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <button className="btn-primary col-span-2 py-4 text-base" onClick={() => grabar(p.id)} disabled={ocupado || grabando}>
                🎙️ Grabar audio
              </button>
              <label className={`btn-secondary cursor-pointer py-4 text-center ${ocupado || grabando ? "pointer-events-none opacity-50" : ""}`}>
                📁 Elegir audio
                <input type="file" accept="audio/*,.opus,.ogg,.m4a,.mp3,.aac,.wav" hidden onChange={(e) => { elegirAudio(p.id, e.target.files?.[0]); e.target.value = ""; }} />
              </label>
            </div>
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
        <label className={`btn-secondary col-span-2 cursor-pointer ${ocupado || grabando ? "pointer-events-none opacity-50" : ""}`}>
          📁 Elegir audios guardados (sin foto)
          <input type="file" accept="audio/*,.opus,.ogg,.m4a,.mp3,.aac,.wav" multiple hidden onChange={(e) => { Array.from(e.target.files ?? []).forEach((f) => elegirAudio(crypto.randomUUID(), f)); e.target.value = ""; }} />
        </label>
      </div>

      <details className="card">
        <summary className="cursor-pointer text-sm font-medium text-slate-600">📝 Agregar nota escrita (opcional)</summary>
        <textarea className="input mt-2 min-h-20" value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Algo que quieras agregar por escrito..." />
      </details>

      {aviso && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{aviso}</p>}
      {grabando && <p className="text-center text-xs text-slate-500">Mientras grabás, la pantalla queda encendida. Si se corta, lo grabado no se pierde.</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {estado && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{estado} No cierres la app hasta que termine de subir.</p>}

      <div className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-panel/95 p-3 backdrop-blur">
        <button
          className="btn-primary mx-auto block w-full max-w-xl py-4 text-base"
          disabled={ocupado || grabando || !obraId || (!pares.length && !notas.trim())}
          onClick={generar}
        >
          ✨ Generar {tipo === "semanal" ? "parte semanal" : `informe de visita${fotosTanda ? ` (${fotosTanda === 1 ? "1 foto" : `${fotosTanda} fotos`})` : ""}`}
        </button>
      </div>
    </div>
  );
}
