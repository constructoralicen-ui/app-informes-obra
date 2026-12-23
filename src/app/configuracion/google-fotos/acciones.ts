"use server";

import { revalidatePath } from "next/cache";
import { requerirAdmin } from "@/lib/auth";
import type { Resultado } from "@/app/acciones";
import { leerConexion, tokenDe } from "@/lib/drive/conexion";
import { crearAlbum, permiteFotos } from "@/lib/drive/fotos";
import { createAdminClient } from "@/lib/supabase/server";

/** Crea en Google Fotos el álbum de una obra. Con `otro`, reemplaza al que tenía (que sigue estando en Google). */
export async function crearAlbumDeObra(obraId: string, otro = false): Promise<Resultado> {
  await requerirAdmin();
  try {
    const c = await leerConexion();
    if (!c?.refresh_token) return { ok: false, mensaje: "La cuenta de Google no está conectada." };
    if (!permiteFotos(c.permisos)) return { ok: false, mensaje: "Falta el permiso de Google Fotos: volvé a conectar la cuenta y aceptalo." };
    const db = createAdminClient();
    const [{ data: obra }, { data: tiene }] = await Promise.all([
      db.from("obras").select("nombre").eq("id", obraId).maybeSingle(),
      db.from("fotos_albumes").select("album_id").eq("obra_id", obraId).maybeSingle(),
    ]);
    if (!obra) return { ok: false, mensaje: "No encontré la obra." };
    if (tiene && !otro) return { ok: true, mensaje: "La obra ya tiene su álbum." };
    const album = await crearAlbum(await tokenDe(c), `${obra.nombre} - Partes semanales`);
    const { error } = await db.from("fotos_albumes").upsert({
      obra_id: obraId,
      album_id: album.id,
      titulo: album.title ?? obra.nombre,
      enlace: album.productUrl ?? null,
      creado_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : "No se pudo crear el álbum." };
  }
  revalidatePath("/configuracion/google-fotos");
  return { ok: true, mensaje: "Álbum creado." };
}
