"use server";

import { revalidatePath } from "next/cache";
import { requerirAdmin, requerirUsuario } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import type { Prioridad } from "@/lib/tipos";
import { leerGuia } from "@/lib/guia";
import { headers } from "next/headers";
import { registrarWebhooks, type WebhookGuardado } from "@/lib/clickup";
import { sincronizarHaciaClickUp } from "@/lib/sincronizar";

// ---------- Obras (admin) ----------
export async function guardarObra(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const id = formData.get("id") as string | null;
  const datos = {
    nombre: String(formData.get("nombre") ?? "").trim(),
    direccion: String(formData.get("direccion") ?? "").trim() || null,
    clickup_list_id: String(formData.get("clickup_list_id") ?? "").trim() || null,
    ...(formData.has("indicaciones_ia")
      ? { indicaciones_ia: String(formData.get("indicaciones_ia") ?? "").trim() || null }
      : {}),
    activa: formData.get("activa") !== "false",
  };
  if (!datos.nombre) throw new Error("La obra necesita un nombre");
  const { error } = id
    ? await supabase.from("obras").update(datos).eq("id", id)
    : await supabase.from("obras").insert(datos);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
  revalidatePath("/obras");
}

export async function guardarIndicacionesGenerales(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase
    .from("ajustes")
    .upsert({ clave: "indicaciones_ia", valor: String(formData.get("valor") ?? "").trim() || null });
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export type ResultadoGuia = { ok: boolean; mensaje: string } | null;

/** Importa la guía de lenguaje de obra (Excel) y la guarda como indicaciones para la IA. */
export async function importarGuia(_prev: ResultadoGuia, formData: FormData): Promise<ResultadoGuia> {
  const { supabase } = await requerirAdmin();
  const archivo = formData.get("archivo");
  if (!(archivo instanceof File) || !archivo.size) return { ok: false, mensaje: "Elegí el archivo Excel de la guía." };
  try {
    const guia = await leerGuia(await archivo.arrayBuffer());
    if (guia.glosario) {
      const { error } = await supabase.from("ajustes").upsert([{ clave: "indicaciones_glosario", valor: guia.glosario }]);
      if (error) throw new Error(error.message);
    }
    if (!guia.esGuia) {
      return guia.glosarioItems
        ? { ok: true, mensaje: `Glosario importado: ${guia.glosarioItems} expresiones. La IA ya las usa para redactar las tareas.` }
        : { ok: false, mensaje: "No encontré hojas de la guía ni una hoja Glosario en ese archivo." };
    }
    const { error } = await supabase.from("ajustes").upsert([
      { clave: "indicaciones_guia", valor: guia.texto || null },
      { clave: "mapa_obras", valor: JSON.stringify(guia.mapaObras) },
      { clave: "opciones_guia", valor: JSON.stringify(guia.opciones) },
      { clave: "guia_importada", valor: new Date().toISOString() },
    ]);
    if (error) throw new Error(error.message);

    // Asociar listas de ClickUp a las obras de la app que coinciden por nombre
    const { data: obras } = await supabase.from("obras").select("id, nombre");
    let asociadas = 0;
    const sinObra: string[] = [];
    for (const [nombre, lista] of Object.entries(guia.listas)) {
      const o = obras?.find((x) => x.nombre.trim().toLowerCase() === nombre.trim().toLowerCase());
      if (!o || !lista) {
        sinObra.push(nombre);
        continue;
      }
      await supabase.from("obras").update({ clickup_list_id: lista }).eq("id", o.id);
      asociadas++;
    }
    // Crear usuarios para los encargados con mail y contraseña (los que ya existen no se tocan)
    const admin = createAdminClient();
    const { data: existentes } = await admin.from("profiles").select("email");
    const ya = new Set((existentes ?? []).map((p) => (p.email ?? "").toLowerCase()));
    const creados: string[] = [];
    const fallidos: string[] = [];
    for (const u of guia.usuarios) {
      if (ya.has(u.mail)) continue;
      if (u.clave.length < 6) {
        fallidos.push(`${u.nombre} (la contraseña tiene que tener al menos 6 caracteres)`);
        continue;
      }
      const { error: eu } = await admin.auth.admin.createUser({
        email: u.mail,
        password: u.clave,
        email_confirm: true,
        user_metadata: { nombre: u.nombre },
      });
      if (eu) fallidos.push(`${u.nombre} (${eu.message})`);
      else {
        creados.push(u.nombre);
        ya.add(u.mail);
      }
    }

    revalidatePath("/admin");
    return {
      ok: !fallidos.length,
      mensaje:
        (creados.length ? `Usuarios creados: ${creados.join(", ")}. ` : "") +
        (fallidos.length ? `No se pudieron crear: ${fallidos.join("; ")}. ` : "") +
        (!creados.length && !fallidos.length
          ? guia.usuarios.length
            ? `Los ${guia.usuarios.length} encargados con mail y contraseña ya tenían usuario. `
            : `No se crearon usuarios: no encontré encargados con mail y contraseña (columnas leídas en la hoja Encargados: ${guia.columnasEncargados.join(", ") || "ninguna"}). `
          : "") +
        `Guía importada: ${guia.completados} indicaciones.` +
        (guia.glosarioItems ? ` Glosario: ${guia.glosarioItems} expresiones.` : "") +
        ` Listas desplegables: ${guia.opciones.subobras.length} subobras, ${guia.opciones.rubros.length} rubros, ${guia.opciones.unidades.length} unidades, ${guia.opciones.encargados.length} encargados` +
        ` (${guia.opciones.encargados.filter((e) => e.mail).length} con mail).` +
        (asociadas ? ` Listas de ClickUp asociadas a ${asociadas} obras.` : "") +
        (sinObra.length ? ` Estas obras no existen en la app con ese nombre: ${sinObra.join(", ")}.` : ""),
    };
  } catch (e) {
    return { ok: false, mensaje: `No se pudo leer la guía: ${e instanceof Error ? e.message : "error"}` };
  }
}

// ---------- Usuarios (admin) ----------
export async function crearUsuario(formData: FormData) {
  await requerirAdmin();
  const admin = createAdminClient();
  const email = String(formData.get("email") ?? "").trim();
  const nombre = String(formData.get("nombre") ?? "").trim();
  const clave = String(formData.get("clave") ?? "");
  const { error } = await admin.auth.admin.createUser({
    email,
    password: clave,
    email_confirm: true,
    user_metadata: { nombre },
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export async function actualizarUsuario(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const id = String(formData.get("id"));
  const { error } = await supabase
    .from("profiles")
    .update({
      nombre: String(formData.get("nombre") ?? "").trim() || null,
      rol: formData.get("rol") === "admin" ? "admin" : "usuario",
      clickup_user_id: String(formData.get("clickup_user_id") ?? "").trim() || null,
      ...(formData.has("pres_admin") ? { pres_admin: formData.get("pres_admin") === "true" } : {}),
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export async function asignarMiembro(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const obra_id = String(formData.get("obra_id"));
  const user_id = String(formData.get("user_id"));
  const permiso = String(formData.get("permiso"));
  if (permiso === "ninguno") {
    await supabase.from("obra_miembros").delete().eq("obra_id", obra_id).eq("user_id", user_id);
  } else {
    await supabase
      .from("obra_miembros")
      .upsert({ obra_id, user_id, permiso: permiso === "lector" ? "lector" : "editor" });
  }
  revalidatePath("/admin");
}

// ---------- Tareas ----------
export async function actualizarTarea(
  id: string,
  cambios: Partial<{
    titulo: string;
    descripcion: string;
    rubro: string;
    proveedor: string;
    encargado: string;
    encargado_id: string | null;
    prioridad: Prioridad;
    fecha_limite: string | null;
    ubicacion: string | null;
    unidad: string | null;
    cantidad: number | null;
    subobra: string | null;
    fotos: number[];
    incluir: boolean;
  }>,
) {
  const { supabase } = await requerirUsuario();
  const { error } = await supabase.from("tareas").update(cambios).eq("id", id).is("clickup_task_id", null);
  if (error) throw new Error(error.message);
}

type CambiosTarea = Parameters<typeof actualizarTarea>[1];

/**
 * Guarda los cambios del informe (título y tareas). Las tareas que ya están en ClickUp
 * se actualizan también allá.
 */
export async function guardarCambios(
  informeId: string,
  datos: { titulo?: string; tareas: { id: string; cambios: CambiosTarea }[] },
) {
  const { supabase } = await requerirUsuario();
  // Con el cliente del usuario: RLS confirma que puede ver el informe, y verificamos que pueda editarlo
  const { data: informe } = await supabase.from("informes").select("obra_id").eq("id", informeId).maybeSingle();
  if (!informe) throw new Error("Informe no encontrado");
  const { data: puede } = await supabase.rpc("puede_editar", { o: informe.obra_id });
  if (!puede) throw new Error("No tenés permiso para editar este informe");
  if (datos.titulo !== undefined) {
    const { error } = await supabase
      .from("informes")
      .update({ titulo: datos.titulo.trim() || null, updated_at: new Date().toISOString() })
      .eq("id", informeId);
    if (error) throw new Error(error.message);
  }
  const { data: antes } = await supabase
    .from("tareas")
    .select("id, fotos")
    .in("id", datos.tareas.map((t) => t.id).concat("00000000-0000-0000-0000-000000000000"));
  for (const t of datos.tareas) {
    const { error } = await supabase.from("tareas").update(t.cambios).eq("id", t.id).eq("informe_id", informeId);
    if (error) throw new Error(error.message);
  }
  const fotosNuevas: Record<string, number[]> = {};
  for (const t of datos.tareas) {
    if (!t.cambios.fotos) continue;
    const previas = (antes?.find((a) => a.id === t.id)?.fotos as number[] | null) ?? [];
    fotosNuevas[t.id] = t.cambios.fotos.filter((n) => !previas.includes(n));
  }
  const r = await sincronizarHaciaClickUp(
    informeId,
    datos.tareas.map((t) => t.id),
    { tituloCambiado: datos.titulo !== undefined, fotosNuevas },
  ).catch((e) => ({ actualizadas: 0, avisos: [`ClickUp: ${e instanceof Error ? e.message : "error"}`] }));
  revalidatePath(`/informes/${informeId}`);
  return r;
}

/** Registra en ClickUp el aviso de cambios para que vuelvan solos a la app. */
export async function activarSincronizacion(): Promise<{ ok: boolean; mensaje: string }> {
  const { supabase } = await requerirAdmin();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  if (!host || host.startsWith("localhost")) return { ok: false, mensaje: "Activalo desde la app publicada, no desde una prueba local." };
  const { data } = await supabase.from("ajustes").select("valor").eq("clave", "clickup_webhooks").maybeSingle();
  let anteriores: WebhookGuardado[] = [];
  try {
    anteriores = JSON.parse(data?.valor ?? "[]");
  } catch {}
  try {
    const nuevos = await registrarWebhooks(`${proto}://${host}/api/clickup/webhook`, anteriores);
    const { error } = await supabase.from("ajustes").upsert([
      { clave: "clickup_webhooks", valor: JSON.stringify(nuevos) },
      { clave: "clickup_webhooks_activado", valor: new Date().toISOString() },
    ]);
    if (error) throw new Error(error.message);
    revalidatePath("/admin");
    return { ok: true, mensaje: `Listo: los cambios que hagas en ClickUp se van a ver en la app (${nuevos.length} espacio/s de trabajo).` };
  } catch (e) {
    return { ok: false, mensaje: `No se pudo activar: ${e instanceof Error ? e.message : "error"}` };
  }
}

export async function agregarTarea(informeId: string, obraId: string) {
  const { supabase } = await requerirUsuario();
  const { data, error } = await supabase
    .from("tareas")
    .insert({ informe_id: informeId, obra_id: obraId, titulo: "Nueva tarea" })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function borrarTarea(id: string) {
  const { supabase } = await requerirUsuario();
  await supabase.from("tareas").delete().eq("id", id).is("clickup_task_id", null);
}

export async function borrarInforme(id: string, obraId: string): Promise<{ ok: boolean; mensaje: string }> {
  const { supabase } = await requerirUsuario();
  const { data: archivos } = await supabase.from("archivos").select("storage_path").eq("informe_id", id);
  // RLS: solo el admin o quien lo cargó pueden borrarlo
  const { data: borrados, error } = await supabase.from("informes").delete().eq("id", id).select("id");
  if (error) return { ok: false, mensaje: `No se pudo eliminar: ${error.message}` };
  if (!borrados?.length) return { ok: false, mensaje: "Solo el administrador o quien cargó el informe lo puede eliminar." };
  if (archivos?.length) await createAdminClient().storage.from("evidencias").remove(archivos.map((a) => a.storage_path));
  revalidatePath(`/obras/${obraId}`);
  revalidatePath("/obras");
  return { ok: true, mensaje: "Eliminado" };
}

// ---------- Crédito de IA (admin) ----------
/** Guarda el saldo que figura hoy en la página de Claude u OpenAI; desde ahora se descuenta lo que gasta la app. */
export async function guardarCredito(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const proveedor = String(formData.get("proveedor"));
  if (proveedor !== "claude" && proveedor !== "openai") throw new Error("Proveedor desconocido");
  const saldo = Number(String(formData.get("saldo") ?? "").replace(",", "."));
  if (!Number.isFinite(saldo) || saldo < 0) throw new Error("Escribí un monto en dólares, por ejemplo 5");
  const { error } = await supabase
    .from("ajustes")
    .upsert({ clave: `credito_${proveedor}`, valor: JSON.stringify({ saldo, desde: new Date().toISOString() }) });
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}
