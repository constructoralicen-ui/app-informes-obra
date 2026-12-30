"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { EXT, comprimirFoto } from "@/lib/medios";
import { nombreFotos } from "@/lib/fotos";
import { TIPOS, type TipoInforme } from "@/lib/tipoInforme";
import { PRIORIDADES, type Prioridad } from "@/lib/tipos";
import { useGrabadora } from "@/lib/useGrabadora";
import { guardarCarga, leerCarga } from "@/lib/borrador";
import { useAvisoAlCerrar } from "@/lib/useAutoguardado";
import { anotarAbierto, quitarAbierto } from "@/lib/abiertos";
import { CampoSubobra, useSubobras } from "@/components/CampoSubobra";
import { enviarDuda, type EnvioDuda } from "@/app/informes/nuevo/acciones";
import type { SubobrasElegidas } from "@/lib/subobras";

type Medio = { blob: Blob; url: string; ext: string };
/** Un recuadro: una o más fotos con su texto y/o su audio. Sin fotos = audio o nota general. */
type Recuadro = { id: string; fotos: Medio[]; audio?: Medio; mas?: Medio[]; texto: string; subobra?: string; prioridad?: Prioridad };
type MedioG = { blob: Blob; ext: string };
/** `foto` es como se guardaba cuando había una sola por recuadro: puede quedar una carga así en el celular. */
type RecuadroG = { id: string; foto?: MedioG; fotos?: MedioG[]; audio?: MedioG; mas?: MedioG[]; texto: string; subobra?: string; prioridad?: Prioridad };
const conUrl = (m?: MedioG): Medio | undefined => m && { ...m, url: URL.createObjectURL(m.blob) };
const sinUrl = (m?: Medio): MedioG | undefined => m && { blob: m.blob, ext: m.ext };
const aGuardar = (r: Recuadro): RecuadroG => ({ id: r.id, texto: r.texto, subobra: r.subobra, prioridad: r.prioridad, fotos: r.fotos.map((m) => sinUrl(m)!), audio: sinUrl(r.audio), mas: r.mas?.map((m) => sinUrl(m)!) });
const deGuardado = (r: RecuadroG): Recuadro => ({ id: r.id, texto: r.texto, subobra: r.subobra, prioridad: r.prioridad, fotos: (r.fotos ?? (r.foto ? [r.foto] : [])).map((m) => conUrl(m)!), audio: conUrl(r.audio), mas: r.mas?.map((m) => conUrl(m)!) });

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const GENERAL_VACIO: Recuadro = { id: "general", fotos: [], texto: "" };
const DUDAS_VACIO: Recuadro = { id: "dudas", fotos: [], texto: "" };
const renglones = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);
/** Recordatorio de lo que conviene aclarar en cada audio, antes de describir las tareas. */
const PREGUNTAS = ["¿Ubicación?", "¿Cantidad y unidad?", "¿Fecha límite?"];
/** Solo en los informes: los trabajos de un parte ya están hechos. */
const PREGUNTA_PRIORIDAD = "¿Prioridad?";
/** Texto de la nota, con la prioridad que se haya tocado para que la IA la ponga en sus tareas. */
const notasDe = (r: Recuadro) => [r.texto.trim(), r.prioridad && `Prioridad elegida: ${r.prioridad}`].filter(Boolean).join("\n");
/** Lo que entra en un envío al servidor, con margen. */
const MAX_AUDIO_DUDA = 4 * 1024 * 1024;
const ACEPTA_AUDIO = "audio/*,.opus,.ogg,.m4a,.mp3,.aac,.wav";

/** Números (desde 1) de las fotos de un recuadro, contando las de los recuadros anteriores. */
function numerosDeFotos(rs: Recuadro[], i: number) {
  const antes = rs.slice(0, i).reduce((n, r) => n + r.fotos.length, 0);
  return rs[i].fotos.map((_, j) => antes + j + 1);
}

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

/** La base todavía pide la obra: falta la migración que permite cargar sin ella. */
const mensajeDe = (e: { code?: string; message: string }) =>
  e.code === "23502" || e.code === "42501" ? "Todavía no se puede cargar sin obra: falta ejecutar la migración 033 en Supabase. Elegí una obra." : e.message;

/** `obraId` null: se carga sin obra. `borrador` cambia el nombre con que se guarda lo pendiente (por defecto, uno por obra). */
export function CargaInforme({ obraId, tipo, borrador = obraId ?? "sin-obra" }: { obraId: string | null; tipo: TipoInforme; borrador?: string }) {
  const router = useRouter();
  const [recuadros, setRecuadros] = useState<Recuadro[]>([]);
  const [general, setGeneral] = useState<Recuadro>(GENERAL_VACIO);
  /** Dudas para la semana próxima: van a ClickUp, no al parte. */
  const [dudas, setDudas] = useState<Recuadro>(DUDAS_VACIO);
  const [estado, setEstado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const t = TIPOS[tipo];
  const subobras = useSubobras(obraId);
  const [faltaSubobra, setFaltaSubobra] = useState(false);
  /** La última elegida: es la que ya viene puesta en la foto siguiente. */
  const ultima = useRef<string | undefined>(undefined);
  /** SubObra de un recuadro; vacía si es de otra obra (se cambió la obra después de elegirla). */
  const subobraDe = (r: Recuadro) => (r.subobra && subobras.opciones?.includes(r.subobra) ? r.subobra : "");
  function agregarAudio(id: string, audio: Medio) {
    const sumar = (r: Recuadro): Recuadro => (r.audio ? { ...r, mas: [...(r.mas ?? []), audio] } : { ...r, audio });
    if (id === "general") setGeneral(sumar);
    else if (id === "dudas") setDudas(sumar);
    else setRecuadros((rs) => rs.map((r) => (r.id === id ? sumar(r) : r)));
  }

  const clave = `carga-${borrador}-${tipo}`;
  /** Audio que se está grabando: se guarda aparte hasta terminarlo. */
  const claveGrabacion = `${clave}-grabacion`;
  const { grabandoEn, segundos, grabar: empezar, detener } = useGrabadora((id, audio, cortado) => {
    agregarAudio(id, audio);
    guardarCarga(claveGrabacion, null);
    if (cortado) setAviso("La grabación se cortó (seguramente se bloqueó la pantalla). Se guardó lo grabado hasta ahí: tocá \"Seguir grabando\" para continuar.");
  }, (id, audio) => guardarCarga(claveGrabacion, { id, audio }));

  // Lo cargado y sin enviar queda guardado en el celular (si se cierra la app o se tilda, no se pierde)
  const cargado = useRef(false);
  const [sinRespaldo, setSinRespaldo] = useState(false);
  useEffect(() => {
    let vigente = true;
    Promise.all([
      leerCarga<{ recuadros: RecuadroG[]; general: RecuadroG; dudas?: RecuadroG }>(clave),
      leerCarga<{ id: string; audio: MedioG }>(claveGrabacion),
    ]).then(([b, g]) => {
      if (!vigente) return;
      if (b) {
        setRecuadros(b.recuadros.map(deGuardado));
        setGeneral(deGuardado(b.general));
        if (b.dudas) setDudas(deGuardado(b.dudas));
      }
      if (g) {
        const audio = conUrl(g.audio)!;
        // Si su foto ya no está, el audio pasa al comentario general
        const id = g.id === "dudas" || b?.recuadros.some((r) => r.id === g.id) ? g.id : "general";
        agregarAudio(id, audio);
        guardarCarga(claveGrabacion, null);
      }
      if (b || g) setAviso(`Recuperamos lo que habías cargado y no se envió.${g ? " La grabación se cortó al cerrar la app: quedó hasta ahí, escuchala antes de seguir." : ""}`);
      cargado.current = true;
    });
    return () => {
      vigente = false;
    };
  }, [clave, claveGrabacion]);
  useEffect(() => {
    if (!cargado.current) return;
    const vacio = !recuadros.length && ![general, dudas].some((r) => r.audio || r.texto.trim());
    const enlace = location.pathname + location.search;
    if (vacio) quitarAbierto(enlace);
    else anotarAbierto(enlace, `${tipo === "semanal" ? "Parte semanal" : "Informe"} sin enviar`);
    guardarCarga(clave, vacio ? null : { recuadros: recuadros.map(aGuardar), general: aGuardar(general), dudas: aGuardar(dudas) }).then((ok) => setSinRespaldo(!ok));
  }, [clave, tipo, recuadros, general, dudas]);

  function cambiar(id: string, cambios: Partial<Recuadro>) {
    if (id === "general") setGeneral((g) => ({ ...g, ...cambios }));
    else if (id === "dudas") setDudas((d) => ({ ...d, ...cambios }));
    else setRecuadros((rs) => rs.map((r) => (r.id === id ? { ...r, ...cambios } : r)));
  }

  /** Con `id`, las fotos se suman a ese recuadro (mismo audio o texto). Sin `id`, cada foto abre un recuadro nuevo. */
  async function agregarFotos(files: FileList | null, id?: string) {
    setError(null);
    // Se copia la lista antes de esperar: el campo se vacía enseguida para poder elegir de nuevo
    const nuevas: Medio[] = [];
    for (const f of Array.from(files ?? [])) {
      const blob = await comprimirFoto(f);
      nuevas.push({ blob, url: URL.createObjectURL(blob), ext: "jpg" });
    }
    if (id) setRecuadros((rs) => rs.map((r) => (r.id === id ? { ...r, fotos: [...r.fotos, ...nuevas] } : r)));
    else setRecuadros((rs) => [...rs, ...nuevas.map((m) => ({ id: crypto.randomUUID(), fotos: [m], texto: "", subobra: ultima.current }))]);
  }

  async function grabar(id: string) {
    setError(null);
    setAviso(null);
    const e = await empezar(id);
    if (e) setError(e);
  }

  /** Crea un informe y sube sus fotos y audios. Las fotos de un recuadro y su audio comparten el prefijo "pNN-". */
  async function subirInforme(
    supabase: ReturnType<typeof createClient>,
    autor: string,
    conFotos: Recuadro[],
    gen: Recuadro | null,
    notas: string,
    tanda: { id: string; orden: number } | null,
    avance?: (i: number, n: number) => void,
  ) {
    const elegidas: SubobrasElegidas = Object.fromEntries(
      [...conFotos.map((r, i) => [String(i + 1), subobraDe(r)]), ...(gen ? [["general", subobraDe(gen)]] : [])].filter(([, s]) => s),
    );
    const datos = { obra_id: obraId, autor_id: autor, notas: notas || null, tipo, tanda_id: tanda?.id ?? null, tanda_orden: tanda?.orden ?? null };
    const crear = (d: object) => supabase.from("informes").insert(d).select("id").single();
    const hayElegidas = Object.keys(elegidas).length > 0;
    let { data: informe, error: e1 } = await crear(hayElegidas ? { ...datos, subobras: elegidas } : datos);
    if (hayElegidas && e1?.code === "PGRST204") {
      // Falta la migración 035: la SubObra va escrita en las notas, para que la lea la IA
      const escritas = [
        ...conFotos.map((r, i) => subobraDe(r) && `SubObra de ${nombreFotos(numerosDeFotos(conFotos, i))}: ${subobraDe(r)}`),
        gen && subobraDe(gen) && `SubObra del comentario general: ${subobraDe(gen)}`,
      ].filter(Boolean);
      ({ data: informe, error: e1 } = await crear({ ...datos, notas: [notas, ...escritas].filter(Boolean).join("\n") }));
    }
    if (e1 || !informe) throw new Error(e1 ? (obraId ? e1.message : mensajeDe(e1)) : "No se pudo crear el informe");

    const archivos: { tipo: "foto" | "audio"; medio: Medio; nombre: string }[] = [];
    conFotos.forEach((r, i) => {
      const p = `p${String(i + 1).padStart(2, "0")}`;
      r.fotos.forEach((m, j) => archivos.push({ tipo: "foto", medio: m, nombre: `${p}-foto${j ? `-${j + 1}` : ""}.${m.ext}` }));
      if (r.audio) archivos.push({ tipo: "audio", medio: r.audio, nombre: `${p}-audio.${r.audio.ext}` });
      (r.mas ?? []).forEach((m, j) => archivos.push({ tipo: "audio", medio: m, nombre: `${p}-audio-${j + 2}.${m.ext}` }));
    });
    if (gen?.audio) archivos.push({ tipo: "audio", medio: gen.audio, nombre: `general-audio.${gen.audio.ext}` });
    (gen?.mas ?? []).forEach((m, j) => archivos.push({ tipo: "audio", medio: m, nombre: `general-audio-${j + 2}.${m.ext}` }));

    for (const [i, a] of archivos.entries()) {
      avance?.(i + 1, archivos.length);
      const path = `${obraId ?? autor}/${informe.id}/${a.nombre}`;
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

  /** Dudas ya enviadas, por si hay que tocar Generar más de una vez. */
  const enviadas = useRef(0);
  const sinEncargado = useRef(false);
  /** Tarea principal ya creada en ClickUp, y para qué obra: al reintentar, las dudas que faltan van adentro. */
  const principal = useRef<{ obra: string | null; id: string } | null>(null);
  /** Manda cada renglón y cada audio a ClickUp como subtarea de una sola tarea. Lo enviado se saca de la carga, así al reintentar no se repite. */
  async function enviarDudas(): Promise<string | null> {
    const textos = renglones(dudas.texto);
    const audios = [dudas.audio, ...(dudas.mas ?? [])].filter((a) => a != null);
    if (audios.some((a) => a.blob.size > MAX_AUDIO_DUDA)) return "Hay un audio demasiado largo en las dudas. Grabá cada duda en un audio corto.";
    const total = textos.length + audios.length;
    for (let n = 1; textos.length || audios.length; n++) {
      setEstado(`Enviando dudas a ClickUp: ${n} de ${total}...`);
      const datos = new FormData();
      if (obraId) datos.set("obra", obraId);
      if (textos.length) datos.set("texto", textos[0]);
      else datos.set("audio", new File([audios[0].blob], `duda.${audios[0].ext}`, { type: audios[0].blob.type }));
      if (principal.current?.obra === obraId) datos.set("principal", principal.current.id);
      const r = await enviarDuda(datos).catch((): EnvioDuda => ({ ok: false, mensaje: "no hubo respuesta, revisá la señal" }));
      if (r.principal) principal.current = { obra: obraId, id: r.principal };
      sinEncargado.current ||= !!r.sinEncargado;
      if (!r.ok) return `No se pudo enviar una duda a ClickUp (${r.mensaje}). Quedó guardada acá: tocá Generar de nuevo o, para hacer el parte sin ella, borrala.`;
      enviadas.current++;
      if (textos.length) textos.shift();
      else audios.shift();
      setDudas({ ...DUDAS_VACIO, texto: textos.join("\n"), audio: audios[0], mas: audios.slice(1) });
    }
    return null;
  }

  async function generar() {
    setError(null);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return setError("Tu sesión expiró. Volvé a ingresar.");
    const conFoto = recuadros.filter((r) => r.fotos.length);
    const hayGeneral = !!(general.audio || general.texto.trim());
    if (!subobras.opciones) return setError(subobras.fallo ? "No se pudieron leer las subobras de la obra. Tocá Reintentar." : "Esperá un momento: se están buscando las subobras de la obra.");
    if (subobras.opciones.length) {
      const faltan = [
        ...recuadros.flatMap((r, i) => (r.fotos.length && !subobraDe(r) ? [etiqueta(r, i)] : [])),
        ...(hayGeneral && !subobraDe(general) ? ["Comentario general"] : []),
      ];
      setFaltaSubobra(faltan.length > 0);
      if (faltan.length) return setError(`Falta elegir la SubObra en: ${faltan.join(", ")}.`);
    }

    // Informe de visita: una tanda, con un informe por recuadro (y el comentario general como uno más).
    // Así en la app y en ClickUp queda: Tanda > Foto > tareas.
    if (tipo === "visita") {
      const tandaId = crypto.randomUUID();
      const { error: et } = await supabase.from("tandas").insert({ id: tandaId, obra_id: obraId });
      if (et && !obraId && mensajeDe(et) !== et.message) return setError(mensajeDe(et));
      if (et) return setError(`No se pudo empezar la carga (${et.message}). Revisá la señal y probá de nuevo.`);
      const trabajos = [
        ...conFoto.map((r, i) => ({ fotos: [r], gen: null, notas: notasDe(r), orden: i + 1, id: r.id })),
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
              if (t.id === "general") setGeneral(GENERAL_VACIO);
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
      quitarAbierto(location.pathname + location.search);
      await guardarCarga(clave, null);
      return router.push(obraId ? `/obras/${obraId}` : "/obras");
    }

    // Parte semanal: todo junto en un solo parte. Los textos de cada recuadro van como notas, con los números de sus fotos.
    const notas = [
      ...conFoto.map((r, i) => (r.texto.trim() ? `${nombreFotos(numerosDeFotos(conFoto, i))}: ${r.texto.trim()}` : "")),
      general.texto.trim(),
    ].filter(Boolean).join("\n");
    const falla = await enviarDudas();
    if (falla) {
      setEstado(null);
      return setError(falla);
    }
    setEstado("Creando...");
    let id: string;
    try {
      id = await subirInforme(supabase, user.id, conFoto, hayGeneral ? general : null, notas, null, (i, n) => setEstado(`Subiendo ${i} de ${n}...`));
    } catch (e) {
      setEstado(null);
      return setError(e instanceof Error ? e.message : "No se pudo crear");
    }
    quitarAbierto(location.pathname + location.search);
    await guardarCarga(clave, null); // ya subido: se borra lo guardado en el celular
    setEstado("La IA está transcribiendo y armando todo. Puede tardar un par de minutos...");
    const res = await fetch(`/api/informes/${id}/procesar`, { method: "POST" });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error ?? "Error al procesar. Podés reintentar desde el informe.");
    }
    router.push(`/informes/${id}${enviadas.current ? `?dudas=${enviadas.current}${sinEncargado.current ? "&encargado=no" : ""}` : ""}`);
  }

  const ocupado = estado !== null;
  const grabando = grabandoEn !== null;
  // Lo demás ya está en el dispositivo: solo se avisa por lo que se cortaría o no entró
  useAvisoAlCerrar(ocupado || grabando || sinRespaldo);
  const bloqueo = ocupado || grabando ? "pointer-events-none opacity-50" : "";
  const vacio = !recuadros.length && !general.audio && !general.texto.trim();

  /**
   * En el parte las fotos se numeran corridas ("Fotos 2 y 3"). En la visita cada recuadro es un informe
   * que se llama "Foto N", así que se muestra ese número y cuántas fotos tiene.
   */
  const etiqueta = (r: Recuadro, i: number) =>
    tipo === "semanal" ? nombreFotos(numerosDeFotos(recuadros, i)) : `Foto ${i + 1}${r.fotos.length > 1 ? ` · ${r.fotos.length} imágenes` : ""}`;

  function elegirSubobra(r: Recuadro, subobra: string) {
    setError(null);
    ultima.current = subobra || undefined;
    cambiar(r.id, { subobra });
  }

  const sinElegir = recuadros.filter((r) => !subobraDe(r));
  const campoSubobra = (r: Recuadro) => (
    <div>
      <CampoSubobra subobras={subobras} valor={subobraDe(r)} onChange={(s) => elegirSubobra(r, s)} disabled={ocupado} falta={faltaSubobra} />
      {r.id !== "general" && subobraDe(r) && sinElegir.length > 0 && (
        <button
          className="mt-1 text-sm text-celeste hover:underline"
          onClick={() => setRecuadros((rs) => rs.map((x) => (subobraDe(x) ? x : { ...x, subobra: subobraDe(r) })))}
          disabled={ocupado}
        >
          {sinElegir.length === 1 ? "Usar también en la nota que falta" : `Usar también en las ${sinElegir.length} notas que faltan`}
        </button>
      )}
    </div>
  );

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
            <button className="btn-secondary w-full" onClick={() => grabar(r.id)} disabled={ocupado || grabando}>🎙️ {r.id === "dudas" ? "Grabar otra duda" : "Seguir grabando"}</button>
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
            <span className={`rounded-full px-3 py-1 text-sm font-semibold ${t.chip}`}>{etiqueta(r, i)}</span>
            <button className="text-sm text-red-600" onClick={() => setRecuadros((rs) => rs.filter((x) => x.id !== r.id))} disabled={ocupado || grabando}>
              {r.fotos.length > 1 ? "Quitar todo" : "Quitar foto"}
            </button>
          </div>
          <div className={r.fotos.length > 1 ? "grid grid-cols-2 gap-2 sm:grid-cols-3" : ""}>
            {r.fotos.map((f, j) => (
              <div key={f.url} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={f.url}
                  alt={r.fotos.length > 1 ? `${etiqueta(r, i)}, imagen ${j + 1}` : etiqueta(r, i)}
                  className={`w-full rounded-lg object-cover ${r.fotos.length > 1 ? "aspect-square" : "max-h-80"}`}
                />
                {r.fotos.length > 1 && (
                  <button
                    className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-lg text-white"
                    aria-label={`Quitar la imagen ${j + 1}`}
                    onClick={() => cambiar(r.id, { fotos: r.fotos.filter((x) => x !== f) })}
                    disabled={ocupado || grabando}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
          <div>
            <p className="mb-1 text-xs text-slate-500">¿Hace falta más de una foto para explicarlo? Sumalas acá, con el mismo audio o texto.</p>
            <div className="grid grid-cols-2 gap-2">
              <label className={`btn-secondary cursor-pointer text-center ${bloqueo}`}>
                📷 Sacar otra
                <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { agregarFotos(e.target.files, r.id); e.target.value = ""; }} />
              </label>
              <label className={`btn-secondary cursor-pointer text-center ${bloqueo}`}>
                🖼️ De la galería
                <input type="file" accept="image/*" multiple hidden onChange={(e) => { agregarFotos(e.target.files, r.id); e.target.value = ""; }} />
              </label>
            </div>
          </div>
          {obraId && campoSubobra(r)}
          <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
            <p className="font-semibold">Antes de describir las tareas, aclará:</p>
            <ul className="mt-1 list-disc pl-5">{(tipo === "visita" ? [...PREGUNTAS, PREGUNTA_PRIORIDAD] : PREGUNTAS).map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
          {tipo === "visita" && (
            <div role="group" aria-label="Prioridad">
              <p className="label">Prioridad (tocá una o decila en el audio)</p>
              <div className="grid grid-cols-4 gap-2">
                {PRIORIDADES.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={r.prioridad === p}
                    className={`btn px-1 py-2 text-sm capitalize ${r.prioridad === p ? t.boton : "btn-secondary"}`}
                    onClick={() => cambiar(r.id, { prioridad: r.prioridad === p ? undefined : p })}
                    disabled={ocupado}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="text-xs text-slate-500">
            Contá qué se ve en {r.fotos.length > 1 ? "estas fotos" : "esta foto"}: escribilo o grabá un audio (o las dos cosas).
          </p>
          {complementos(r, r.fotos.length > 1 ? "Texto sobre estas fotos (opcional)" : "Texto sobre esta foto (opcional)")}
        </div>
      ))}

      <div className="grid grid-cols-2 gap-2">
        <label className={`btn col-span-2 cursor-pointer py-5 text-lg ${t.boton} ${bloqueo}`}>
          📷 {recuadros.length ? "Sacar foto para otra nota" : "Sacar foto"}
          <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { agregarFotos(e.target.files); e.target.value = ""; }} />
        </label>
        <label className={`btn-secondary col-span-2 cursor-pointer ${bloqueo}`}>
          🖼️ Subir fotos de la galería (una nota por foto)
          <input type="file" accept="image/*" multiple hidden onChange={(e) => { agregarFotos(e.target.files); e.target.value = ""; }} />
        </label>
      </div>

      <div className="card space-y-3">
        <h2 className="font-semibold">Comentario general (opcional)</h2>
        <p className="text-xs text-slate-500">Para lo que no corresponde a una foto en particular.</p>
        {obraId && (general.audio || general.texto.trim()) && campoSubobra(general)}
        {complementos(general, "Algo que quieras agregar por escrito...")}
      </div>

      {tipo === "semanal" && (
        <div className="card space-y-3">
          <h2 className="font-semibold">Dudas para la semana próxima (opcional)</h2>
          <p className="text-xs text-slate-500">
            No aparecen en el parte: van a ClickUp en una tarea, cada una como subtarea. Escribí una por renglón o grabá cada una en un audio.
          </p>
          {complementos(dudas, "Una duda por renglón...")}
          {vacio && (dudas.audio || dudas.texto.trim()) && <p className="text-xs text-slate-500">Se envían al generar el parte: falta cargar al menos una foto o un comentario.</p>}
        </div>
      )}

      {sinRespaldo && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">No hay lugar en este dispositivo para conservar lo cargado: si cerrás la app antes de tocar Generar, se pierde.</p>}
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
