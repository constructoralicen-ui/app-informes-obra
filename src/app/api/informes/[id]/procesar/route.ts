import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { generarInforme, transcribirAudio } from "@/lib/ia";
import { opcionesParaIA } from "@/lib/clickup";

export const maxDuration = 300;

const IMAGEN_OK = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type MimeImagen = (typeof IMAGEN_OK)[number];

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  // Con el cliente del usuario: RLS confirma que puede ver el informe
  const { data: informe } = await supabase
    .from("informes")
    .select("id, obra_id, notas, obras(nombre, clickup_list_id, indicaciones_ia)")
    .eq("id", id)
    .single();
  if (!informe) return NextResponse.json({ error: "Informe no encontrado" }, { status: 404 });
  const { data: puede } = await supabase.rpc("puede_editar", { o: informe.obra_id });
  if (!puede) return NextResponse.json({ error: "Sin permiso para editar" }, { status: 403 });

  const admin = createAdminClient();
  await admin.from("informes").update({ estado: "procesando", error: null }).eq("id", id);

  try {
    const { data: archivos } = await admin
      .from("archivos")
      .select("*")
      .eq("informe_id", id)
      .order("created_at");

    const transcripciones: string[] = [];
    const fotos: { media_type: MimeImagen; data: string }[] = [];

    // Carga rápida desde el celular: cada foto y su audio comparten el prefijo "pNN-" en el nombre.
    // Así la IA sabe qué audio explica qué foto.
    const par = (path: string) => path.split("/").pop()?.match(/^p(\d+)-/)?.[1];
    const fotoDelPar = new Map<string, number>();
    (archivos ?? []).filter((a) => a.tipo === "foto").forEach((a, i) => {
      const p = par(a.storage_path);
      if (p) fotoDelPar.set(p, i + 1);
    });
    const etiqueta = (path: string) => {
      const p = par(path);
      const n = p ? fotoDelPar.get(p) : undefined;
      return n ? `[Este audio explica la Foto ${n}]\n` : "";
    };

    for (const a of archivos ?? []) {
      if (a.tipo === "audio") {
        if (a.transcripcion) {
          transcripciones.push(etiqueta(a.storage_path) + a.transcripcion);
          continue;
        }
        const { data: blob, error } = await admin.storage.from("evidencias").download(a.storage_path);
        if (error || !blob) throw new Error(`No se pudo leer el audio ${a.storage_path}`);
        const nombre = a.storage_path.split("/").pop() ?? "audio.webm";
        const texto = await transcribirAudio(await blob.arrayBuffer(), nombre, a.mime ?? blob.type);
        await admin.from("archivos").update({ transcripcion: texto }).eq("id", a.id);
        transcripciones.push(etiqueta(a.storage_path) + texto);
      } else {
        const { data: blob, error } = await admin.storage.from("evidencias").download(a.storage_path);
        if (error || !blob) throw new Error(`No se pudo leer la foto ${a.storage_path}`);
        const mime = (IMAGEN_OK as readonly string[]).includes(a.mime ?? "") ? (a.mime as MimeImagen) : "image/jpeg";
        fotos.push({ media_type: mime, data: Buffer.from(await blob.arrayBuffer()).toString("base64") });
      }
    }

    const { data: perfiles } = await admin.from("profiles").select("id, nombre");
    const { data: ajustes } = await admin
      .from("ajustes")
      .select("clave, valor")
      .in("clave", ["indicaciones_ia", "indicaciones_guia"]);
    const ajuste = (k: string) => ajustes?.find((a) => a.clave === k)?.valor;
    const obraInfo = informe.obras as unknown as {
      nombre: string;
      clickup_list_id: string | null;
      indicaciones_ia: string | null;
    } | null;
    const obraNombre = obraInfo?.nombre ?? "";

    // Opciones reales de los campos de ClickUp de esta obra (rubros, proveedores, encargados)
    const opciones =
      obraInfo?.clickup_list_id && process.env.CLICKUP_API_TOKEN
        ? await opcionesParaIA(obraInfo.clickup_list_id).catch(() => null)
        : null;

    const resultado = await generarInforme({
      obra: obraNombre,
      transcripciones,
      notas: informe.notas,
      fotos,
      usuarios: (perfiles ?? []).map((p) => p.nombre).filter(Boolean) as string[],
      opciones,
      indicaciones: [ajuste("indicaciones_ia"), ajuste("indicaciones_guia"), obraInfo?.indicaciones_ia].filter(Boolean).join("\n\n"),
    });

    // Reemplaza las tareas que todavía no se enviaron a ClickUp
    await admin.from("tareas").delete().eq("informe_id", id).is("clickup_task_id", null);
    const hoy = new Date().toISOString().slice(0, 10);
    const filas = resultado.tareas.map((t) => {
      const match = (perfiles ?? []).find(
        (p) => p.nombre && t.encargado && p.nombre.toLowerCase() === t.encargado.toLowerCase(),
      );
      return {
        informe_id: id,
        obra_id: informe.obra_id,
        titulo: t.titulo,
        descripcion: t.descripcion,
        rubro: t.rubro || null,
        proveedor: t.proveedor || null,
        encargado: t.encargado || null,
        encargado_id: match?.id ?? null,
        prioridad: t.prioridad,
        fecha_creacion: hoy,
        fecha_limite: /^\d{4}-\d{2}-\d{2}$/.test(t.fecha_limite) ? t.fecha_limite : null,
        ubicacion: t.ubicacion || null,
        unidad: t.unidad || null,
        cantidad: t.cantidad && Number.isFinite(Number(t.cantidad.replace(",", "."))) ? Number(t.cantidad.replace(",", ".")) : null,
        subobra: t.subobra || null,
        fotos: t.fotos.filter((n) => Number.isInteger(n) && n >= 1 && n <= fotos.length),
      };
    });
    if (filas.length) await admin.from("tareas").insert(filas);

    await admin
      .from("informes")
      .update({
        estado: "listo",
        titulo: resultado.informe.titulo,
        contenido: resultado.informe,
        transcripcion: transcripciones.join("\n\n---\n\n"),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);

    return NextResponse.json({ ok: true, tareas: filas.length });
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : "Error desconocido";
    await admin.from("informes").update({ estado: "error", error: mensaje }).eq("id", id);
    return NextResponse.json({ error: mensaje }, { status: 500 });
  }
}
