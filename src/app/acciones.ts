"use server";

import { revalidatePath } from "next/cache";
import { puedeEditarInforme, requerirAdmin, requerirUsuario } from "@/lib/auth";
import { anotarOpciones } from "@/lib/obrasNuevas";
import { createAdminClient } from "@/lib/supabase/server";
import { SECTORES, type Sector } from "@/lib/permisos";
import type { Nivel, Prioridad, Rol } from "@/lib/tipos";
import { mensajeOtraPestana, type TipoArchivo } from "@/lib/archivos";
import { archivoDeOtraPestana } from "@/lib/reconocerArchivo";
import { leerGuia, parsearOpciones } from "@/lib/guia";
import { opcionesVigentes } from "@/lib/desplegables";
import { ajustesGuia } from "@/lib/presupuestos/datosPedido";
import { subobrasDe } from "@/lib/subobras";
import { headers } from "next/headers";
import { after } from "next/server";
import { idDeLista, nombreLista, normalizar, registrarWebhooks, type WebhookGuardado } from "@/lib/clickup";
import { documentoDe } from "@/lib/drive/documentos";
import { programarEnDrive } from "@/lib/drive/guardar";
import { programarMudanza } from "@/lib/drive/medios";
import { enviarConObraNueva } from "@/lib/procesar";
import { tituloParte } from "@/lib/titulos";
import { sincronizarHaciaClickUp } from "@/lib/sincronizar";

// ---------- Obras (admin) ----------
export type Resultado = { ok: boolean; mensaje: string };

/** Crea o modifica una obra. Su lista de ClickUp se maneja aparte, con vincularObra. */
export async function guardarObra(formData: FormData): Promise<Resultado> {
  const { supabase } = await requerirAdmin();
  const id = formData.get("id") as string | null;
  const nombre = String(formData.get("nombre") ?? "").trim();
  if (!nombre) return { ok: false, mensaje: "La obra necesita un nombre." };
  const datos = {
    nombre,
    direccion: String(formData.get("direccion") ?? "").trim() || null,
    ...(formData.has("indicaciones_ia")
      ? { indicaciones_ia: String(formData.get("indicaciones_ia") ?? "").trim() || null }
      : {}),
    activa: formData.get("activa") !== "false",
  };
  if (id) {
    const { data: antes } = await supabase.from("obras").select("nombre").eq("id", id).maybeSingle();
    if (antes && antes.nombre !== nombre) {
      try {
        await anotarOpciones(supabase, [{ anterior: antes.nombre, nombre }]);
      } catch (e) {
        return { ok: false, mensaje: `No se pudo guardar: ${e instanceof Error ? e.message : "error"}` };
      }
    }
  }
  const { error } = id
    ? await supabase.from("obras").update(datos).eq("id", id)
    : await supabase.from("obras").insert(datos);
  if (error) return { ok: false, mensaje: `No se pudo guardar: ${error.message}` };
  revalidatePath("/configuracion", "layout");
  revalidatePath("/obras");
  return { ok: true, mensaje: id ? "Cambios guardados." : `Obra ${nombre} creada. Su lista de ClickUp se vincula en Conexiones > Obras con ClickUp.` };
}

/**
 * Guarda la lista de ClickUp de una obra (enlace o número, comprobando que exista; vacío la desvincula) y la opción del
 * desplegable Obra con la que salen sus tareas. Si la lista cambió, la obra toma su nombre.
 */
export async function vincularObra(id: string, pegado: string, opcion: string | null): Promise<Resultado & { lista?: string | null }> {
  const { supabase } = await requerirAdmin();
  const lista = pegado.trim() ? idDeLista(pegado.trim()) : null;
  if (pegado.trim() && !lista) return { ok: false, mensaje: "No se guardó: pegá el enlace de la lista de ClickUp o su número." };
  const { data: obras, error: alLeer } = await supabase.from("obras").select("id, nombre, clickup_list_id");
  const antes = obras?.find((o) => o.id === id);
  if (!antes) return { ok: false, mensaje: `No se pudo guardar: ${alLeer?.message ?? "la obra ya no existe"}` };
  const cambioLista = lista !== antes.clickup_list_id;
  let nombre = antes.nombre as string;
  let mensaje = cambioLista ? "La obra ya no está vinculada con ClickUp." : "Cambios guardados.";
  if (lista && cambioLista) {
    try {
      const enClickUp = await nombreLista(lista);
      if (enClickUp === null)
        return { ok: false, mensaje: `No se guardó: ClickUp no encuentra la lista ${lista}, o la app no tiene acceso a ella. Revisá el número.` };
      const repetida = obras!.some((o) => o.id !== id && normalizar(o.nombre) === normalizar(enClickUp));
      if (!repetida) nombre = enClickUp.trim();
      mensaje = `Obra vinculada con ClickUp: lista "${enClickUp}".${repetida ? " No tomó ese nombre porque ya hay otra obra que se llama así." : ""}`;
    } catch {
      mensaje = `Guardado, pero ClickUp no respondió y no se pudo comprobar la lista ${lista}.`;
    }
  }
  if (opcion || nombre !== antes.nombre) {
    try {
      await anotarOpciones(supabase, [{ anterior: antes.nombre, nombre, opcion }]);
    } catch (e) {
      return { ok: false, mensaje: `No se pudo guardar: ${e instanceof Error ? e.message : "error"}` };
    }
  }
  const { data, error } = await supabase.from("obras").update({ nombre, clickup_list_id: lista }).eq("id", id).select("id");
  if (error || !data.length) return { ok: false, mensaje: `No se pudo guardar: ${error?.message ?? "la obra ya no existe"}` };
  revalidatePath("/configuracion", "layout");
  revalidatePath("/obras");
  return { ok: true, mensaje, lista };
}

export async function guardarIndicacionesGenerales(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase
    .from("ajustes")
    .upsert({ clave: "indicaciones_ia", valor: String(formData.get("valor") ?? "").trim() || null });
  if (error) throw new Error(error.message);
  revalidatePath("/configuracion", "layout");
}

export type ResultadoGuia = { ok: boolean; mensaje: string; corresponde?: TipoArchivo } | null;

/** Importa la guía de lenguaje de obra (Excel) y la guarda como indicaciones para la IA. */
export async function importarGuia(_prev: ResultadoGuia, formData: FormData): Promise<ResultadoGuia> {
  const { supabase } = await requerirAdmin();
  const archivo = formData.get("archivo");
  if (!(archivo instanceof File) || !archivo.size) return { ok: false, mensaje: "Elegí el archivo Excel de la guía." };
  try {
    const datos = await archivo.arrayBuffer();
    const otra = await archivoDeOtraPestana(datos, "guia");
    if (otra) return { ok: false, mensaje: mensajeOtraPestana(otra), corresponde: otra };
    const guia = await leerGuia(datos);
    if (guia.glosario) {
      const { error } = await supabase.from("ajustes").upsert([{ clave: "indicaciones_glosario", valor: guia.glosario }]);
      if (error) throw new Error(error.message);
    }
    if (!guia.esGuia) {
      return guia.glosarioItems
        ? { ok: true, mensaje: `Glosario importado: ${guia.glosarioItems} expresiones. La IA ya las usa para redactar las tareas.` }
        : { ok: false, mensaje: "No encontré hojas de la guía ni una hoja Glosario en ese archivo." };
    }
    // Lo que ya se asoció en Obras con ClickUp vale más que lo que diga la guía
    const [{ data: obras }, { data: mapa }] = await Promise.all([
      supabase.from("obras").select("id, nombre"),
      supabase.from("ajustes").select("valor").eq("clave", "mapa_obras").maybeSingle(),
    ]);
    let previo: Record<string, string> = {};
    try {
      previo = JSON.parse(mapa?.valor ?? "{}");
    } catch {}
    previo = Object.fromEntries(Object.entries(previo).filter(([nombre]) => obras?.some((o) => o.nombre === nombre)));
    const { error } = await supabase.from("ajustes").upsert([
      { clave: "indicaciones_guia", valor: guia.texto || null },
      { clave: "mapa_obras", valor: JSON.stringify({ ...guia.mapaObras, ...previo }) },
      { clave: "opciones_guia", valor: JSON.stringify(guia.opciones) },
      { clave: "guia_importada", valor: new Date().toISOString() },
    ]);
    if (error) throw new Error(error.message);

    // Asociar listas de ClickUp a las obras de la app que coinciden por nombre
    let asociadas = 0;
    const sinObra: string[] = [];
    for (const [nombre, lista] of Object.entries(guia.listas)) {
      const igual = (x: string | undefined) => x?.trim().toLowerCase() === nombre.trim().toLowerCase();
      const o = obras?.find((x) => igual(x.nombre)) ?? obras?.find((x) => igual(previo[x.nombre]));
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

    revalidatePath("/configuracion", "layout");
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
  revalidatePath("/configuracion", "layout");
}

export interface DatosUsuario {
  nombre: string;
  rol: Rol;
  clickup_user_id: string;
  /** null si falta la migración 020: los sectores no se tocan. */
  sectores: Record<Sector, Nivel> | null;
  /** Solo las obras que cambiaron. */
  obras: { obra_id: string; nivel: Nivel }[];
}

/** Guarda los datos de un usuario, los sectores que usa y las obras a las que entra. */
export async function guardarUsuario(id: string, d: DatosUsuario): Promise<Resultado> {
  const { supabase, user } = await requerirAdmin();
  if (id === user.id && d.rol !== "admin") return { ok: false, mensaje: "No te podés sacar a vos mismo el rol de administrador." };
  const niveles: Nivel[] = ["ninguno", "lectura", "edicion"];
  if (![...Object.values(d.sectores ?? {}), ...d.obras.map((o) => o.nivel)].every((n) => niveles.includes(n)))
    return { ok: false, mensaje: "Hay un permiso que no es válido." };

  const { error } = await supabase
    .from("profiles")
    .update({
      nombre: d.nombre.trim() || null,
      rol: d.rol === "admin" ? "admin" : "usuario",
      clickup_user_id: d.clickup_user_id.trim() || null,
      ...(d.sectores && Object.fromEntries(SECTORES.map((s) => [`acceso_${s.clave}`, d.sectores![s.clave]]))),
    })
    .eq("id", id);
  if (error) return { ok: false, mensaje: `No se pudo guardar: ${error.message}` };

  const quitar = d.obras.filter((o) => o.nivel === "ninguno").map((o) => o.obra_id);
  const dar = d.obras.filter((o) => o.nivel !== "ninguno");
  const [r1, r2] = await Promise.all([
    quitar.length ? supabase.from("obra_miembros").delete().eq("user_id", id).in("obra_id", quitar) : { error: null },
    dar.length
      ? supabase
          .from("obra_miembros")
          .upsert(dar.map((o) => ({ obra_id: o.obra_id, user_id: id, permiso: o.nivel === "edicion" ? "editor" : "lector" })))
      : { error: null },
  ]);
  const falla = r1.error ?? r2.error;
  if (falla) return { ok: false, mensaje: `No se pudieron guardar todas las obras: ${falla.message}` };
  revalidatePath("/configuracion", "layout");
  return { ok: true, mensaje: "Permisos guardados." };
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
  const { data: informe } = await supabase.from("informes").select("id, obra_id, tipo, tanda_id").eq("id", informeId).maybeSingle();
  if (!informe) throw new Error("Informe no encontrado");
  if (!(await puedeEditarInforme(informe))) throw new Error("No tenés permiso para editar este informe");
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
  programarEnDrive(...documentoDe(informe));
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
    revalidatePath("/configuracion", "layout");
    return { ok: true, mensaje: `Listo: los cambios que hagas en ClickUp se van a ver en la app (${nuevos.length} espacio/s de trabajo).` };
  } catch (e) {
    return { ok: false, mensaje: `No se pudo activar: ${e instanceof Error ? e.message : "error"}` };
  }
}

export async function agregarTarea(informeId: string, obraId: string | null) {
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
  const { data } = await supabase.from("tareas").delete().eq("id", id).is("clickup_task_id", null).select("informes(id, tipo, tanda_id)").maybeSingle();
  if (data) programarEnDrive(...documentoDe(data.informes as unknown as Parameters<typeof documentoDe>[0]));
}

export async function borrarInforme(id: string, obraId: string | null): Promise<{ ok: boolean; mensaje: string }> {
  const { supabase } = await requerirUsuario();
  const { data: archivos } = await supabase.from("archivos").select("storage_path").eq("informe_id", id);
  // RLS: solo el admin o quien lo cargó pueden borrarlo
  const { data: borrados, error } = await supabase.from("informes").delete().eq("id", id).select("id, tipo, tanda_id");
  if (error) return { ok: false, mensaje: `No se pudo eliminar: ${error.message}` };
  if (!borrados?.length) return { ok: false, mensaje: "Solo el administrador o quien cargó el informe lo puede eliminar." };
  if (archivos?.length) await createAdminClient().storage.from("evidencias").remove(archivos.map((a) => a.storage_path));
  // El PDF de la visita sale sin la nota eliminada; el que ya está en Drive no se borra
  if (borrados[0].tanda_id) programarEnDrive(...documentoDe(borrados[0]));
  if (obraId) revalidatePath(`/obras/${obraId}`);
  revalidatePath("/obras");
  return { ok: true, mensaje: "Eliminado" };
}

/** Subobras para elegir al cargar un informe o parte. Si hay, es obligatorio elegir una. */
export async function subobrasDeObra(obraId: string): Promise<string[]> {
  const { supabase } = await requerirUsuario();
  const [{ data: obra, error }, ajustes] = await Promise.all([
    supabase.from("obras").select("nombre, clickup_list_id").eq("id", obraId).maybeSingle(),
    ajustesGuia(supabase),
  ]);
  if (error || !obra) throw new Error(error?.message ?? "Obra no encontrada");
  const valor = (clave: string) => ajustes?.find((a) => a.clave === clave)?.valor as string | undefined;
  let enClickUp: string | undefined;
  try {
    enClickUp = (JSON.parse(valor("mapa_obras") ?? "{}") as Record<string, string>)[obra.nombre];
  } catch {}
  const { subobras } = await opcionesVigentes(parsearOpciones(valor("opciones_guia")), obra.clickup_list_id);
  return subobrasDe(subobras, [obra.nombre, enClickUp]).propias;
}

/** Le pone la obra a un informe o parte cargado sin ella (en una visita, a todas sus notas) y sigue lo que esperaba la obra: ClickUp y Google. */
export async function asignarObraInforme(id: string, obraId: string, subobra: string | null): Promise<{ ok: boolean; mensaje: string }> {
  const { supabase } = await requerirUsuario();
  const opciones = await subobrasDeObra(obraId).catch(() => null);
  if (!opciones) return { ok: false, mensaje: "No se pudieron leer las subobras de esa obra. Probá de nuevo." };
  if (subobra ? !opciones.includes(subobra) : opciones.length) return { ok: false, mensaje: "Elegí la SubObra." };
  const { data, error } = await supabase.rpc("asignar_obra_informe", { i: id, o: obraId });
  // P0001: mensajes propios de la función
  if (error) return { ok: false, mensaje: error.code === "P0001" ? error.message : `No se pudo asignar la obra: ${error.message}` };
  const ids = (data ?? []) as string[];

  const admin = createAdminClient();
  let sinSubobra = false;
  if (subobra) {
    // Antes de mandarlas a ClickUp. Queda anotada en el informe por si después se vuelve a armar con la IA
    const [{ error: et }] = await Promise.all([
      admin.from("tareas").update({ subobra }).in("informe_id", ids),
      admin.from("informes").update({ subobras: { todas: subobra } }).in("id", ids),
    ]);
    sinSubobra = !!et;
  }
  const { data: informes } = await admin.from("informes").select("id, titulo, tipo, tanda_id, estado, created_at, obras(nombre)").in("id", ids);
  for (const i of informes ?? []) {
    const obra = (i.obras as unknown as { nombre: string } | null)?.nombre ?? "";
    // El título del parte lleva el nombre de la obra (salvo que lo hayan cambiado a mano)
    if (i.tipo === "semanal" && i.titulo === tituloParte("", i.created_at))
      await admin.from("informes").update({ titulo: tituloParte(obra, i.created_at) }).eq("id", i.id);
    if (i.estado === "listo") programarMudanza(i.id);
  }
  const listo = informes?.find((i) => i.estado === "listo");
  if (listo) programarEnDrive(...documentoDe(listo));
  const h = await headers();
  const origen = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  after(() => enviarConObraNueva(ids, origen));

  ids.forEach((x) => revalidatePath(`/informes/${x}`));
  revalidatePath("/obras");
  revalidatePath(`/obras/${obraId}`);
  revalidatePath("/presupuestos");
  return { ok: true, mensaje: sinSubobra ? "Se guardó la obra, pero no la SubObra: elegila en cada tarea." : "Obra guardada." };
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
  revalidatePath("/configuracion", "layout");
}
