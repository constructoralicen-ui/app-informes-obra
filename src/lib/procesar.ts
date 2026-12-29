import { createAdminClient } from "@/lib/supabase/server";
import { generarInforme, transcribirAudio } from "@/lib/ia";
import { adjuntarArchivo, contextoLista, marcarNotaDeReunion, normalizar, crearTareaClickUp, crearTareaInforme, opcionesParaIA } from "@/lib/clickup";
import type { ContenidoInforme, Tarea } from "@/lib/tipos";
import { opcionesVigentes } from "@/lib/desplegables";
import { parsearOpciones } from "@/lib/guia";
import { subobrasDe, type SubobrasElegidas } from "@/lib/subobras";
import type { OpcionesIA, PedidoInforme } from "@/lib/ia";
import { nombreFotos } from "@/lib/fotos";
import { guardarSugerenciasIA } from "@/lib/sugerenciasIA";
import { prioridadMaxima, tituloFoto, tituloParte, tituloVisita } from "@/lib/titulos";

const IMAGEN_OK = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type MimeImagen = (typeof IMAGEN_OK)[number];
/** Tamaño total (en base64) de las fotos que se mandan a la IA sin achicar. */
const MAX_FOTOS_IA = 24 * 1024 * 1024;

/**
 * Procesa el informe con IA y, si salió bien y la obra tiene lista de ClickUp, lo envía automáticamente.
 * Un error al enviar a ClickUp queda guardado en el informe (se puede reintentar desde la app).
 */
export async function procesarYEnviar(id: string, origen: string) {
  const r = await procesarInforme(id);
  if (!r.ok) return { procesado: r, clickup: null };
  const admin = createAdminClient();
  const { data } = await admin.from("informes").select("tipo, obras(clickup_list_id)").eq("id", id).single();
  // El parte semanal no va a ClickUp: solo se usa el PDF
  if (data?.tipo === "semanal") return { procesado: r, clickup: null };
  const lista = (data?.obras as unknown as { clickup_list_id: string | null } | null)?.clickup_list_id;
  if (!lista || !process.env.CLICKUP_API_TOKEN || !r.tareas) return { procesado: r, clickup: null };
  return { procesado: r, clickup: await enviarSolo(id, origen) };
}

/** Envía a ClickUp sin que nadie lo pida; si falla, el problema queda anotado en el informe. */
async function enviarSolo(id: string, origen: string) {
  let ck: ResultadoClickUp;
  try {
    ck = await enviarAClickUp(id, origen);
  } catch (e) {
    ck = { status: 500, error: e instanceof Error ? e.message : "error" };
  }
  const problema = ck.error ?? (ck.errores?.length ? ck.errores.join(" | ") : null);
  if (problema) await createAdminClient().from("informes").update({ error: `ClickUp: ${problema}` }).eq("id", id);
  return ck;
}

/** Los informes que recién reciben su obra van a ClickUp como si se hubieran cargado con ella. */
export async function enviarConObraNueva(ids: string[], origen: string) {
  if (!process.env.CLICKUP_API_TOKEN) return;
  const { data } = await createAdminClient()
    .from("informes")
    .select("id, obras(clickup_list_id), tareas(count)")
    .in("id", ids)
    .eq("tipo", "visita")
    .eq("estado", "listo")
    .is("clickup_task_id", null)
    .order("tanda_orden");
  for (const i of data ?? []) {
    const lista = (i.obras as unknown as { clickup_list_id: string | null } | null)?.clickup_list_id;
    if (lista && (i.tareas as unknown as { count: number }[])[0]?.count) await enviarSolo(i.id, origen);
  }
}

/** Informe con los datos que hacen falta para armarlo. */
export async function leerInforme(id: string) {
  const { data } = await createAdminClient()
    .from("informes")
    .select("*, obras(nombre, clickup_list_id, indicaciones_ia)")
    .eq("id", id)
    .single();
  return data;
}

/**
 * Junta lo que se le manda a la IA: fotos, audios en texto, opciones e indicaciones. No cambia el informe.
 * Un audio sin transcribir se transcribe y se guarda, salvo con `transcribir: false`, que da error.
 */
export async function prepararInforme(informe: NonNullable<Awaited<ReturnType<typeof leerInforme>>>, { transcribir = true } = {}) {
  const admin = createAdminClient();
  const id = informe.id;
  const { data: archivos } = await admin
    .from("archivos")
    .select("*")
    .eq("informe_id", id)
    .order("created_at");

  const transcripciones: string[] = [];
  const fotos: { media_type: MimeImagen; data: string }[] = [];

  // Las fotos de una misma nota y su audio comparten el prefijo "pNN-" en el nombre.
  // Así la IA sabe qué audio explica qué fotos.
  const par = (path: string) => path.split("/").pop()?.match(/^p(\d+)-/)?.[1];
  const fotosDelPar = new Map<string, number[]>();
  (archivos ?? []).filter((a) => a.tipo === "foto").forEach((a, i) => {
    const p = par(a.storage_path);
    if (p) fotosDelPar.set(p, [...(fotosDelPar.get(p) ?? []), i + 1]);
  });
  const etiqueta = (path: string) => {
    const p = par(path);
    const n = p ? fotosDelPar.get(p) : undefined;
    return n ? `[Este audio explica: ${nombreFotos(n)}]\n` : "";
  };

  for (const a of archivos ?? []) {
    if (a.tipo === "audio") {
      if (a.transcripcion) {
        transcripciones.push(etiqueta(a.storage_path) + a.transcripcion);
        continue;
      }
      if (!transcribir) throw new Error("Hay un audio sin transcribir.");
      const { data: blob, error } = await admin.storage.from("evidencias").download(a.storage_path);
      if (error || !blob) throw new Error(`No se pudo leer el audio ${a.storage_path}`);
      const nombre = a.storage_path.split("/").pop() ?? "audio.webm";
      const texto = await transcribirAudio(await blob.arrayBuffer(), nombre, a.mime ?? blob.type, id);
      await admin.from("archivos").update({ transcripcion: texto }).eq("id", a.id);
      transcripciones.push(etiqueta(a.storage_path) + texto);
    } else {
      const { data: blob, error } = await admin.storage.from("evidencias").download(a.storage_path);
      if (error || !blob) throw new Error(`No se pudo leer la foto ${a.storage_path}`);
      const mime = (IMAGEN_OK as readonly string[]).includes(a.mime ?? "") ? (a.mime as MimeImagen) : "image/jpeg";
      fotos.push({ media_type: mime, data: Buffer.from(await blob.arrayBuffer()).toString("base64") });
    }
  }

  // Con muchas fotos el pedido a la IA puede superar su límite de 32 MB: ahí van más chicas
  if (fotos.reduce((n, f) => n + f.data.length, 0) > MAX_FOTOS_IA) {
    const { default: sharp } = await import("sharp");
    for (const f of fotos) {
      const chica = await sharp(Buffer.from(f.data, "base64")).rotate().resize({ width: 1000, height: 1000, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer();
      f.data = chica.toString("base64");
      f.media_type = "image/jpeg";
    }
  }

  const { data: perfiles } = await admin.from("profiles").select("id, nombre, email");
  const { data: ajustes } = await admin
    .from("ajustes")
    .select("clave, valor")
    .in("clave", ["indicaciones_ia", "indicaciones_guia", "indicaciones_glosario", "opciones_guia", "mapa_obras"]);
  const ajuste = (k: string) => ajustes?.find((a) => a.clave === k)?.valor;
  const obraInfo = informe.obras as unknown as {
    nombre: string;
    clickup_list_id: string | null;
    indicaciones_ia: string | null;
  } | null;
  const obraNombre = obraInfo?.nombre ?? "";

  // Opciones reales de los campos de ClickUp de esta obra (rubros, proveedores, encargados)
  const deClickUp =
    obraInfo?.clickup_list_id && process.env.CLICKUP_API_TOKEN
      ? await opcionesParaIA(obraInfo.clickup_list_id).catch(() => null)
      : null;
  // Sin lista propia se usan los desplegables de otra obra; si ClickUp no responde, los de la guía Excel
  const guia = parsearOpciones(ajuste("opciones_guia"));
  let obraClickUp = obraNombre;
  try {
    obraClickUp = (JSON.parse(ajuste("mapa_obras") ?? "{}") as Record<string, string>)[obraNombre] ?? obraNombre;
  } catch {}
  const vigentes = deClickUp ? guia : await opcionesVigentes(guia, obraInfo?.clickup_list_id);
  // Subobras de esta obra; ClickUp las da todas juntas, sin decir de qué obra son
  const deLaObra = (lista: typeof vigentes.subobras) => {
    const { propias, otras } = subobrasDe(lista, [obraNombre, obraClickUp]);
    return propias.length ? propias : otras;
  };
  const deGuia: OpcionesIA = {
    subobras: deLaObra(vigentes.subobras),
    rubros: vigentes.rubros,
    unidades: vigentes.unidades,
    encargados: vigentes.encargados.map((e) => e.nombre),
    proveedores: [],
  };
  const opciones: OpcionesIA = deClickUp
    ? {
        subobras: deClickUp.subobras.length
          ? deLaObra(deClickUp.subobras.flatMap((nombre) => {
              const enGuia = guia.subobras.filter((s) => normalizar(s.nombre) === normalizar(nombre));
              return enGuia.length ? enGuia.map((s) => ({ ...s, nombre })) : [{ nombre, obra: null }];
            }))
          : deGuia.subobras,
        rubros: deClickUp.rubros.length ? deClickUp.rubros : deGuia.rubros,
        unidades: deClickUp.unidades.length ? deClickUp.unidades : deGuia.unidades,
        encargados: deClickUp.encargados.length ? deClickUp.encargados : deGuia.encargados,
        proveedores: deClickUp.proveedores,
      }
    : deGuia;

  // SubObra elegida al cargar, por nota. La IA solo puede usar esas; con una sola no tiene nada que decidir
  const elegidas = (informe.subobras ?? {}) as SubobrasElegidas;
  const subobraDeFoto = new Map<number, string>();
  for (const [p, numeros] of fotosDelPar) {
    const s = elegidas[String(Number(p))] ?? elegidas.todas;
    if (s) numeros.forEach((n) => subobraDeFoto.set(n, s));
  }
  const distintas = [...new Set(Object.values(elegidas))];
  if (distintas.length) opciones.subobras = distintas;
  const subobrasDichas =
    distintas.length > 1
      ? [
          ...[...fotosDelPar].flatMap(([p, n]) => (elegidas[String(Number(p))] ? [`${nombreFotos(n)}: ${elegidas[String(Number(p))]}`] : [])),
          ...(elegidas.general ? [`Comentario general: ${elegidas.general}`] : []),
        ].join("\n")
      : null;
  /** SubObra de una tarea: la que se eligió en la nota de sus fotos. Si no alcanza para saberlo, la que entendió la IA entre las elegidas. */
  const subobraDeTarea = (t: { subobra: string; fotos: number[] }) => {
    if (!distintas.length) return t.subobra || null;
    const deFotos = [...new Set(t.fotos.flatMap((n) => subobraDeFoto.get(n) ?? []))];
    if (deFotos.length === 1) return deFotos[0];
    const candidatas = deFotos.length ? deFotos : distintas;
    return candidatas.find((s) => s === t.subobra) ?? elegidas.general ?? candidatas[0];
  };

  // Encargado de quien cargó el informe (según su mail en la guía; si no está, su nombre de usuario)
  const perfilAutor = perfiles?.find((p) => p.id === informe.autor_id);
  const mailAutor = perfilAutor?.email?.toLowerCase();
  const encargadoAutor = (mailAutor && guia.encargados.find((e) => e.mail === mailAutor)?.nombre) || perfilAutor?.nombre || null;
  const nombreAutor = encargadoAutor || mailAutor?.split("@")[0] || "Sin encargado";

  const pedido: PedidoInforme = {
    obra: obraNombre,
    transcripciones,
    notas: informe.notas,
    fotos,
    usuarios: (perfiles ?? []).map((p) => p.nombre).filter(Boolean) as string[],
    opciones,
    subobras: subobrasDichas,
    semanal: informe.tipo === "semanal",
    indicaciones: [ajuste("indicaciones_ia"), ajuste("indicaciones_guia"), ajuste("indicaciones_glosario"), obraInfo?.indicaciones_ia].filter(Boolean).join("\n\n"),
  };
  return { pedido, perfiles, obraNombre, encargadoAutor, nombreAutor, subobraDeTarea };
}

/** Transcribe audios, arma el informe y las tareas con IA. Usa el cliente admin: verificar permisos antes. */
export async function procesarInforme(id: string): Promise<{ ok: true; tareas: number } | { ok: false; error: string }> {
  const admin = createAdminClient();
  const informe = await leerInforme(id);
  if (!informe) return { ok: false, error: "Informe no encontrado" };
  await admin.from("informes").update({ estado: "procesando", error: null }).eq("id", id);

  try {
    const { pedido, perfiles, obraNombre, encargadoAutor, nombreAutor, subobraDeTarea } = await prepararInforme(informe);
    const { fotos, transcripciones } = pedido;
    const { resultado } = await generarInforme(pedido, { informeId: id });

    // Reemplaza las tareas que todavía no se enviaron a ClickUp
    await admin.from("tareas").delete().eq("informe_id", id).is("clickup_task_id", null);
    const hoy = new Date().toISOString().slice(0, 10);
    const filas = resultado.tareas.map((t) => {
      const encargado = t.encargado || encargadoAutor || "";
      const match = (perfiles ?? []).find(
        (p) => p.nombre && encargado && p.nombre.toLowerCase() === encargado.toLowerCase(),
      );
      return {
        informe_id: id,
        obra_id: informe.obra_id,
        titulo: t.titulo,
        texto_original: t.texto_original.trim() || null,
        descripcion: null,
        rubro: t.rubro || null,
        proveedor: t.proveedor || null,
        encargado: encargado || null,
        encargado_id: match?.id ?? (encargadoAutor && encargado === encargadoAutor ? informe.autor_id : null),
        prioridad: t.prioridad,
        fecha_creacion: hoy,
        fecha_limite: /^\d{4}-\d{2}-\d{2}$/.test(t.fecha_limite) ? t.fecha_limite : null,
        ubicacion: t.ubicacion || null,
        unidad: t.unidad || null,
        cantidad: t.cantidad && Number.isFinite(Number(t.cantidad.replace(",", "."))) ? Number(t.cantidad.replace(",", ".")) : null,
        subobra: subobraDeTarea(t),
        fotos: t.fotos.filter((n) => Number.isInteger(n) && n >= 1 && n <= fotos.length),
      };
    });
    if (filas.length) {
      const { error } = await admin.from("tareas").insert(filas);
      // Sin la migración 024 falta esa columna: las tareas se guardan igual
      if (error?.code === "PGRST204") {
        await admin.from("tareas").insert(filas.map((f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== "texto_original"))));
      }
    }

    // Títulos simples: "Parte semanal - Obra - fecha", "Informe de visita (Encargado) - fecha" o, en una tanda, "Foto N (Encargado) - Prioridad"
    let titulo: string;
    if (informe.tipo === "semanal") titulo = tituloParte(obraNombre, informe.created_at);
    else if (informe.tanda_id) {
      const etiqueta = `${fotos.length ? "Foto" : transcripciones.length ? "Audio" : "Nota"} ${informe.tanda_orden ?? 1}`;
      titulo = tituloFoto(etiqueta, nombreAutor, prioridadMaxima(filas.map((f) => f.prioridad)));
      await admin.from("tandas").update({ titulo: tituloVisita(nombreAutor, informe.created_at) }).eq("id", informe.tanda_id).is("titulo", null);
    } else titulo = tituloVisita(nombreAutor, informe.created_at);

    await admin
      .from("informes")
      .update({
        estado: "listo",
        titulo,
        contenido: { ...resultado.informe, titulo },
        transcripcion: transcripciones.join("\n\n---\n\n"),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);
    await guardarSugerenciasIA(id, resultado);

    return { ok: true as const, tareas: filas.length };
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : "Error desconocido";
    await admin.from("informes").update({ estado: "error", error: mensaje }).eq("id", id);
    return { ok: false as const, error: mensaje };
  }
}

/**
 * Devuelve la tarea de ClickUp de una tanda, creándola una sola vez aunque varias fotos se procesen a la vez.
 * La primera que llega la "reserva" (clickup_task_id = 'creando'); las demás esperan a que esté.
 */
async function tareaDeTanda(tandaId: string, crear: () => Promise<{ id: string; url: string }>): Promise<string> {
  const admin = createAdminClient();
  const { data: tomada } = await admin
    .from("tandas")
    .update({ clickup_task_id: "creando" })
    .eq("id", tandaId)
    .is("clickup_task_id", null)
    .select("id");
  if (tomada?.length) {
    try {
      const t = await crear();
      await admin.from("tandas").update({ clickup_task_id: t.id, clickup_url: t.url }).eq("id", tandaId);
      return t.id;
    } catch (e) {
      await admin.from("tandas").update({ clickup_task_id: null }).eq("id", tandaId);
      throw e;
    }
  }
  for (let i = 0; i < 60; i++) {
    const { data } = await admin.from("tandas").select("clickup_task_id").eq("id", tandaId).single();
    if (data?.clickup_task_id && data.clickup_task_id !== "creando") return data.clickup_task_id;
    if (!data?.clickup_task_id) return tareaDeTanda(tandaId, crear); // falló la otra: se intenta de nuevo
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("La tarea de la visita en ClickUp tardó demasiado en crearse");
}

export type ResultadoClickUp = {
  status: number;
  error?: string;
  enviadas?: number;
  errores?: string[];
  avisos?: string[];
  fotos?: number;
  campos?: string[];
  informeUrl?: string | null;
};

/** Crea en ClickUp la tarea del informe con sus tareas como subtareas. Usa el cliente admin: verificar permisos antes. */
export async function enviarAClickUp(id: string, origen: string): Promise<ResultadoClickUp> {
  const admin = createAdminClient();
  const { data: informe } = await admin
    .from("informes")
    .select("id, obra_id, titulo, tipo, contenido, created_at, clickup_task_id, clickup_url, tanda_id, obras(nombre, clickup_list_id)")
    .eq("id", id)
    .single();
  if (!informe) return { status: 404, error: "Informe no encontrado" };
  if (informe.tipo === "semanal") return { status: 400, error: "Los partes semanales no se envían a ClickUp." };

  const obra = informe.obras as unknown as { nombre: string; clickup_list_id: string | null } | null;
  if (!obra) return { status: 400, error: "Primero elegí la obra del informe." };
  if (!obra.clickup_list_id) {
    return { status: 400, error: "Esta obra no tiene lista de ClickUp configurada. Cargala en Configuración > Obras con ClickUp." };
  }

  const { data: tareas } = await admin
    .from("tareas")
    .select("*")
    .eq("informe_id", id)
    .eq("incluir", true)
    .is("clickup_task_id", null)
    .returns<Tarea[]>();
  const { data: perfiles } = await admin.from("profiles").select("id, clickup_user_id");

  // Campos personalizados y miembros de la lista de esta obra
  let contexto;
  try {
    contexto = await contextoLista(obra.clickup_list_id);
  } catch (e) {
    return { status: 502, error: `No se pudo leer la lista de ClickUp: ${e instanceof Error ? e.message : "error"}` };
  }

  // Diagnóstico: qué campos encontramos en la lista
  const encontrados = contexto.campos.map((c) => `${c.name} (${c.type})`);

  // Fotos del informe, para adjuntarlas a cada tarea
  const { data: archivosFoto } = await admin
    .from("archivos")
    .select("storage_path, mime")
    .eq("informe_id", id)
    .eq("tipo", "foto")
    .order("created_at");
  const fotos: ({ blob: Blob; nombre: string } | null)[] = [];
  for (const [i, f] of (archivosFoto ?? []).entries()) {
    const { data: blob } = await admin.storage.from("evidencias").download(f.storage_path);
    // Se mantiene la posición aunque falle una descarga, para que los números coincidan
    fotos.push(blob ? { blob, nombre: `foto-${i + 1}.jpg` } : null);
  }

  // Nombre de la obra en el desplegable de ClickUp (si en la app se llama distinto, lo dice la guía)
  const { data: mapa } = await admin.from("ajustes").select("valor").eq("clave", "mapa_obras").maybeSingle();
  let obraClickUp = obra.nombre;
  try {
    obraClickUp = (JSON.parse(mapa?.valor ?? "{}") as Record<string, string>)[obra.nombre] ?? obra.nombre;
  } catch {}

  // Tarea del informe: agrupa sus tareas como subtareas (se crea una sola vez).
  // En una tanda: "Informe de visita (Encargado) - fecha" > "Foto N (Encargado) - Prioridad" > tareas.
  let parentId: string | null = informe.clickup_task_id;
  let parentUrl: string | null = informe.clickup_url;
  let tandaTaskId: string | null = null;
  if (!parentId && tareas?.length) {
    const contenido = informe.contenido as ContenidoInforme | null;
    const fecha = new Date(informe.created_at).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
    const subobras = [...new Set(tareas.map((t) => t.subobra).filter(Boolean))];
    const enlace = `${origen}/informes/${id}`;
    const base = { obra: obraClickUp, subobra: subobras.length === 1 ? (subobras[0] as string) : null, fecha };
    try {
      if (informe.tanda_id) {
        tandaTaskId = await tareaDeTanda(informe.tanda_id, async () => {
          const { data: tanda } = await admin.from("tandas").select("titulo").eq("id", informe.tanda_id).single();
          return crearTareaInforme(
            obra.clickup_list_id!,
            { ...base, subobra: null, titulo: tanda?.titulo ?? `Informe de visita - ${fecha.split("-").reverse().join("/")}`, descripcion: "" },
            contexto,
          );
        });
      }
      const p = await crearTareaInforme(
        obra.clickup_list_id,
        {
          ...base,
          titulo: informe.titulo ?? "Informe de visita",
          descripcion: [contenido?.resumen ?? "", "", `Informe completo: ${enlace}`].join("\n").trim(),
          parent: tandaTaskId,
          prioridad: informe.tanda_id ? prioridadMaxima(tareas.map((t) => t.prioridad)) : null,
        },
        contexto,
      );
      parentId = p.id;
      parentUrl = p.url;
      await admin.from("informes").update({ clickup_task_id: p.id, clickup_url: p.url }).eq("id", id);
      // Las fotos de la nota también van en su tarea "Foto N"
      if (informe.tanda_id)
        for (const f of fotos) if (f) await adjuntarArchivo(p.id, f.blob, f.nombre).catch(() => {});
    } catch (e) {
      return { status: 502, error: `No se pudo crear la tarea del informe en ClickUp: ${e instanceof Error ? e.message : "error"}` };
    }
  }

  let enviadas = 0;
  let adjuntadas = 0;
  const errores: string[] = [];
  const avisos: string[] = [];
  for (const t of tareas ?? []) {
    try {
      const encargadoClickUpId = perfiles?.find((p) => p.id === t.encargado_id)?.clickup_user_id ?? null;
      const datos = { obra: obraClickUp, encargadoClickUpId, contexto };
      let r;
      try {
        r = await crearTareaClickUp(obra.clickup_list_id, t, { ...datos, parent: parentId });
      } catch (e) {
        // Si la lista no permite subtareas dentro de subtareas, va directo bajo la tarea de la tanda
        if (!informe.tanda_id || !tandaTaskId) throw e;
        r = await crearTareaClickUp(obra.clickup_list_id, t, { ...datos, parent: tandaTaskId });
        avisos.push(`${t.titulo}: quedó bajo la tarea de la visita (activá "subtareas anidadas" en ClickUp para que quede dentro de la foto)`);
      }
      await admin.from("tareas").update({ clickup_task_id: r.id, clickup_url: r.url }).eq("id", t.id);
      enviadas++;
      avisos.push(...r.avisos.map((a) => `${t.titulo}: ${a}`));
      // Solo las fotos que representan esta tarea (números empezando en 1)
      for (const f of (t.fotos ?? []).map((n) => fotos[n - 1]).filter((f) => f != null)) {
        await adjuntarArchivo(r.id, f.blob, f.nombre).then(() => adjuntadas++).catch((e) =>
          avisos.push(`${t.titulo}: no se pudo adjuntar ${f.nombre} (${e instanceof Error ? e.message : "error"})`),
        );
      }
    } catch (e) {
      errores.push(`${t.titulo}: ${e instanceof Error ? e.message : "error"}`);
    }
  }
  // La tarea general (la de la tanda, o la del informe si no es de una tanda) pasa a ser "Nota de reunión"
  const general = tandaTaskId ?? (informe.tanda_id ? null : parentId);
  if (enviadas && general) {
    await marcarNotaDeReunion(general)
      .then((ok) => !ok && avisos.push('En ClickUp no existe el tipo de tarea "Nota de reunión": la tarea general quedó como tarea común.'))
      .catch((e) => avisos.push(`No se pudo cambiar la tarea general a Nota de reunión: ${e instanceof Error ? e.message : "error"}`));
  }
  if (!errores.length) await admin.from("informes").update({ error: null }).eq("id", id).like("error", "ClickUp:%");
  return { status: errores.length && !enviadas ? 502 : 200, enviadas, errores, avisos, fotos: adjuntadas, campos: encontrados, informeUrl: parentUrl };
}
