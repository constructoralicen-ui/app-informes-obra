"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { EXT, comprimirFoto } from "@/lib/medios";
import { TIPOS, type TipoInforme } from "@/lib/tipoInforme";
import { useGrabadora } from "@/lib/useGrabadora";
import { guardarCarga, leerCarga } from "@/lib/borrador";

type Medio = { blob: Blob; url: string; ext: string };
/** Un recuadro: una foto con su texto y/o su audio. Sin foto = audio o nota general. */
type Recuadro = { id: string; foto?: Medio; audio?: Medio; mas?: Medio[]; texto: string };
type MedioG = { blob: Blob; ext: string };
type RecuadroG = { id: string; foto?: MedioG; audio?: MedioG; mas?: MedioG[]; texto: string };
const conUrl = (m?: MedioG): Medio | undefined => m && { ...m, url: URL.createObjectURL(m.blob) };
const sinUrl = (m?: Medio): MedioG | undefined => m && { blob: m.blob, ext: m.ext };
const aGuardar = (r: Recuadro): RecuadroG => ({ id: r.id, texto: r.texto, foto: sinUrl(r.foto), audio: sinUrl(r.audio), mas: r.mas?.map((m) => sinUrl(m)!) });
const deGuardado = (r: RecuadroG): Recuadro => ({ id: r.id, texto: r.texto, foto: conUrl(r.foto), audio: conUrl(r.audio), mas: r.mas?.map((m) => conUrl(m)!) });

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const ACEPTA_AUDIO = "audio/*,.opus,.ogg,.m4a,.mp3,.aac,.wav";

/** Convierte un audio elegido del celular (por ejemplo de WhatsApp) en un formato que se pueda transcribir. */
function medioDeAudio(f: File): Medio {
  let ext = (f.name.split(".").pop() ?? "").toLowerCase();
  let tipo = f.type;
  if (ext === "opus" || tipo === "audio/opus") { ext = "ogg"; tipo = "audio/ogg"; }
  if (!ext || ext.length > 5) ext = EXT[tipo] ?? "m4a";
  if (!tipo) tipo = ext === "mp3" ? "audio/mpeg" : ext === "ogg" ? "audio/ogg" : ext === "wav" ? "audio/wav" : "audio/mp4";
  const blob = new Blob([f], { type: tipo });
  return { blob, url: URL.createObjectURL(blob), ext };
}

export function CargaInforme({ obraId, tipo }: { obraId: string; tipo: TipoInforme }) {
  const router = useRouter();
  const [recuadros, setRecuadros] = useState<Recuadro[]>([]);
  const [general, setGeneral] = useState<Recuadro>({ id: "general", texto: "" });
  const [estado, setEstado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const t = TIPOS[tipo];
  function agregarAudio(id: string, audio: Medio) {
    const sumar = (r: Recuadro): Recuadro => (r.audio ? { ...r, mas: [...(r.mas ?? []), audio] } : { ...r, audio });
    if (id === "general") setGeneral(sumar);
    else setRecuadros((rs) => rs.map((r) => (r.id === id ? sumar(r) : r)));
  }

  const { grabandoEn, segundos, grabar: empezar, detener } = useGrabadora((id, audio, cortado) => {
    agregarAudio(id, audio);
    if (cortado) setAviso("La grabación se cortó (seguramente se bloqueó la pantalla). Se guardó lo grabado hasta ahí: tocá \"Seguir grabando\" para continuar.");
  });

  // Lo cargado y sin enviar queda guardado en el celular (si se cierra la app o se tilda, no se pierde)
  const clave = `carga-${obraId}-${tipo}`;
  const cargado = useRef(false);
  useEffect(() => {
    leerCarga<{ recuadros: RecuadroG[]; general: RecuadroG }>(clave).then((b) => {
      if (b) {
        setRecuadros(b.recuadros.map(deGuardado));
        setGeneral(deGuardado(b.general));
      }
      cargado.current = true;
    });
  }, [clave]);
  useEffect(() => {
    if (!cargado.current) return;
    const vacio = !recuadros.length && !general.audio && !general.texto.trim();
    guardarCarga(clave, vacio ? null : { recuadros: recuadros.map(aGuardar), general: aGuardar(general) });
  }, [clave, recuadros, general]);

  function cambiar(id: string, cambios: Partial<Recuadro>) {
    if (id === "general") setGeneral((g) => ({ ...g, ...cambios }));
    else setRecuadros((rs) => rs.map((r) => (r.id === id ? { ...r, ...cambios } : r)));
  }

  async function agregarFotos(files: FileList | null) {
    setError(null);
    const nuevos: Recuadro[] = [];
    for (const f of Array.from(files ?? [])) {
      const blob = await comprimirFoto(f);
      nuevos.push({ id: crypto.randomUUID(), foto: { blob, url: URL.createObjectURL(blob), ext: "jpg" }, texto: "" });
    }
    setRecuadros((rs) => [...rs, ...nuevos]);
  }

  async function grabar(id: string) {
    setError(null);
    setAviso(null);
    const e = await empezar(id);
    if (e) setError(e);
  }

  /** Crea un informe y sube sus fotos y audios. Cada foto y su audio comparten el prefijo "pNN-". */
  async function subirInforme(
    supabase: ReturnType<typeof createClient>,
    autor: string,
    fotos: Recuadro[],
    gen: Recuadro | null,
    notas: string,
    tanda: { id: string; orden: number } | null,
    avance?: (i: number, n: number) => void,
  ) {
    const { data: informe, error: e1 } = await supabase
      .from("informes")
      .insert({ obra_id: obraId, autor_id: autor, notas: notas || null, tipo, tanda_id: tanda?.id ?? null, tanda_orden: tanda?.orden ?? null })
      .select("id")
      .single();
    if (e1 || !informe) throw new Error(e1?.message ?? "No se pudo crear el informe");

    const archivos: { tipo: "foto" | "audio"; medio: Medio; nombre: string }[] = [];
    fotos.forEach((r, i) => {
      const p = `p${String(i + 1).padStart(2, "0")}`;
      archivos.push({ tipo: "foto", medio: r.foto!, nombre: `${p}-foto.${r.foto!.ext}` });
      if (r.audio) archivos.push({ tipo: "audio", medio: r.audio, nombre: `${p}-audio.${r.audio.ext}` });
      (r.mas ?? []).forEach((m, j) => archivos.push({ tipo: "audio", medio: m, nombre: `${p}-audio-${j + 2}.${m.ext}` }));
    });
    if (gen?.audio) archivos.push({ tipo: "audio", medio: gen.audio, nombre: `general-audio.${gen.audio.ext}` });
    (gen?.mas ?? []).forEach((m, j) => archivos.push({ tipo: "audio", medio: m, nombre: `general-audio-${j + 2}.${m.ext}` }));

    for (const [i, a] of archivos.entries()) {
      avance?.(i + 1, archivos.length);
      const path = `${obraId}/${informe.id}/${a.nombre}`;
      const mime = a.medio.blob.type || "application/octet-stream";
      const { error: e2 } = await supabase.storage.from("evidencias").upload(path, a.medio.blob, { contentType: mime });
      if (e2) {
        await supabase.from("informes").delete().eq("id", informe.id);
        throw new Error(`Error subiendo ${a.nombre}: ${e2.message}`);
      }
      await supabase.from("archivos").insert({ informe_id: informe.id, tipo: a.tipo, storage_path: path, mime });
    }
    return informe.id as string;
  }

  async function generar() {
    setError(null);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return setError("Tu sesión expiró. Volvé a ingresar.");
    const conFoto = recuadros.filter((r) => r.foto);
    const hayGeneral = !!(general.audio || general.texto.trim());

    // Informe de visita: una tanda, con un informe por foto (y el comentario general como uno más).
    // Así en la app y en ClickUp queda: Tanda > Foto > tareas.
    if (tipo === "visita") {
      const tandaId = crypto.randomUUID();
      const { error: et } = await supabase.from("tandas").insert({ id: tandaId, obra_id: obraId });
      if (et) return setError(`No se pudo empezar la carga (${et.message}). Revisá la señal y probá de nuevo.`);
      const trabajos = [
        ...conFoto.map((r, i) => ({ fotos: [r], gen: null, notas: r.texto.trim(), orden: i + 1, id: r.id })),
        ...(hayGeneral ? [{ fotos: [] as Recuadro[], gen: general, notas: general.texto.trim(), orden: 1, id: "general" }] : []),
      ];
      const fallas: string[] = [];
      let hechos = 0;
      setEstado(`Subiendo 0 de ${trabajos.length}...`);
      const cola = [...trabajos];
      await Promise.all(
        Array.from({ length: Math.min(3, cola.length) }, async () => {
          for (let t = cola.shift(); t; t = cola.shift()) {
            try {
              const id = await subirInforme(supabase, user.id, t.fotos, t.gen, t.notas, { id: tandaId, orden: t.orden });
              await fetch(`/api/informes/${id}/procesar?fondo=1`, { method: "POST" });
              // Ya enviado: se saca de lo pendiente
              if (t.id === "general") setGeneral({ id: "general", texto: "" });
              else setRecuadros((rs) => rs.filter((x) => x.id !== t.id));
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
        return setError(`No se pudieron subir ${fallas.length} de ${trabajos.length} (${fallas[0]}). Quedaron guardados acá: revisá la señal y tocá Generar de nuevo.`);
      }
      await guardarCarga(clave, null);
      return router.push(`/obras/${obraId}`);
    }

    // Parte semanal: todo junto en un solo parte. Los textos de cada foto van como notas.
    const notas = [
      ...conFoto.map((r, i) => (r.texto.trim() ? `Foto ${i + 1}: ${r.texto.trim()}` : "")),
      general.texto.trim(),
    ].filter(Boolean).join("\n");
    setEstado("Creando...");
    let id: string;
    try {
      id = await subirInforme(supabase, user.id, conFoto, general, notas, null, (i, n) => setEstado(`Subiendo ${i} de ${n}...`));
    } catch (e) {
      setEstado(null);
      return setError(e instanceof Error ? e.message : "No se pudo crear");
    }
    await guardarCarga(clave, null); // ya subido: se borra lo guardado en el celular
    setEstado("La IA está transcribiendo y armando todo. Puede tardar un par de minutos...");
    const res = await fetch(`/api/informes/${id}/procesar`, { method: "POST" });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error ?? "Error al procesar. Podés reintentar desde el informe.");
    }
    router.push(`/informes/${id}`);
  }

  const ocupado = estado !== null;
  const grabando = grabandoEn !== null;
  const bloqueo = ocupado || grabando ? "pointer-events-none opacity-50" : "";
  const vacio = !recuadros.length && !general.audio && !general.texto.trim();

  /** Texto + audio (grabar o elegir) dentro de un recuadro. */
  // Se llama como función (no como componente) para que el texto no pierda el foco al escribir
  const complementos = (r: Recuadro, placeholder: string) => (
    <div className="space-y-2">
      <textarea
        className="input min-h-16"
        value={r.texto}
        placeholder={placeholder}
        onChange={(e) => cambiar(r.id, { texto: e.target.value })}
        disabled={ocupado}
      />
      {r.audio ? (
        <div className="space-y-2">
          {[r.audio, ...(r.mas ?? [])].map((a, j) => (
            <div key={j} className="flex items-center gap-2">
              <audio controls src={a.url} className="h-10 min-w-0 flex-1" />
              {j === 0 && (
                <button className="text-sm text-red-600" onClick={() => cambiar(r.id, { audio: undefined, mas: undefined })} disabled={ocupado || grabando}>
                  Quitar audio
                </button>
              )}
            </div>
          ))}
          {grabandoEn === r.id ? (
            <button className="btn w-full animate-pulse bg-red-600 py-3 text-white" onClick={detener}>
              ■ Terminar audio ({fmt(segundos)})
            </button>
          ) : (
            <button className="btn-secondary w-full" onClick={() => grabar(r.id)} disabled={ocupado || grabando}>🎙️ Seguir grabando</button>
          )}
        </div>
      ) : grabandoEn === r.id ? (
        <button className="btn w-full animate-pulse bg-red-600 py-3 text-white" onClick={detener}>
          ■ Terminar audio ({fmt(segundos)})
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-secondary" onClick={() => grabar(r.id)} disabled={ocupado || grabando}>🎙️ Grabar audio</button>
          <label className={`btn-secondary cursor-pointer text-center ${bloqueo}`}>
            📁 Subir audio
            <input type="file" accept={ACEPTA_AUDIO} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) cambiar(r.id, { audio: medioDeAudio(f) }); e.target.value = ""; }} />
          </label>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {recuadros.map((r, i) => (
        <div key={r.id} className={`card space-y-3 border-2 ${t.borde}`}>
          <div className="flex items-center justify-between">
            <span className={`rounded-full px-3 py-1 text-sm font-semibold ${t.chip}`}>Foto {i + 1}</span>
            <button className="text-sm text-red-600" onClick={() => setRecuadros((rs) => rs.filter((x) => x.id !== r.id))} disabled={ocupado || grabando}>
              Quitar foto
            </button>
          </div>
          {r.foto && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={r.foto.url} alt={`Foto ${i + 1}`} className="max-h-80 w-full rounded-lg object-cover" />
          )}
          <p className="text-xs text-slate-500">Contá qué se ve en esta foto: escribilo o grabá un audio (o las dos cosas).</p>
          {complementos(r, "Texto sobre esta foto (opcional)")}
        </div>
      ))}

      <div className="grid grid-cols-2 gap-2">
        <label className={`btn col-span-2 cursor-pointer py-5 text-lg ${t.boton} ${bloqueo}`}>
          📷 {recuadros.length ? "Sacar otra foto" : "Sacar foto"}
          <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { agregarFotos(e.target.files); e.target.value = ""; }} />
        </label>
        <label className={`btn-secondary col-span-2 cursor-pointer ${bloqueo}`}>
          🖼️ Subir fotos de la galería
          <input type="file" accept="image/*" multiple hidden onChange={(e) => { agregarFotos(e.target.files); e.target.value = ""; }} />
        </label>
      </div>

      <div className="card space-y-3">
        <h2 className="font-semibold">Comentario general (opcional)</h2>
        <p className="text-xs text-slate-500">Para lo que no corresponde a una foto en particular.</p>
        {complementos(general, "Algo que quieras agregar por escrito...")}
      </div>

      {aviso && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{aviso}</p>}
      {grabando && <p className="text-center text-xs text-slate-500">Mientras grabás, la pantalla queda encendida. Si se corta, lo grabado no se pierde.</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {estado && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{estado}</p>}

      <button className={`btn w-full py-4 text-base ${t.boton}`} disabled={ocupado || grabando || vacio} onClick={generar}>
        ✨ Generar {tipo === "semanal" ? "parte semanal" : "informe y tareas"}
      </button>
    </div>
  );
}
