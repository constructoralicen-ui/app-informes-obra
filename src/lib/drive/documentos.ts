import type { SupabaseClient } from "@supabase/supabase-js";
import { generalesDe } from "@/lib/comparativas/calculo";
import { cargarComparativa } from "@/lib/comparativas/datos";
import { archivoComparativa } from "@/lib/comparativas/exportar";
import { datosPdf, ETIQUETA_NIVEL } from "@/lib/niveles";
import { generarDocumento } from "@/lib/pdf-documento";
import { todasLasFilas } from "@/lib/presupuestos/datos";
import { datosExportacion } from "@/lib/presupuestos/exportar";
import { presupuestoPdf } from "@/lib/presupuestos/pdf";
import { tituloVisita } from "@/lib/titulos";
import type { Formato, TipoDocumento } from "./tipos";

export const MIME: Record<Formato, string> = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export interface DocumentoDrive {
  /** Obra a la que pertenece: define la subcarpeta. Sin id, una obra que no está en la app. */
  obra: { id: string | null; nombre: string } | null;
  /** Subcarpeta dentro de la de la obra. */
  subcarpeta?: string;
  archivos: { formato: Formato; nombre: string; datos: Buffer }[];
}

interface Fuente {
  /** Tabla del documento. Quien puede leer la fila con sus permisos puede pedir el enlace de Drive. */
  tabla: string;
  /** El id puede ser el de una tanda de la tabla informes. */
  porTanda?: boolean;
  /** Ids de todo lo que se guarda en Drive. */
  listar: (db: SupabaseClient) => Promise<string[]>;
  /** Arma los archivos de hoy; null si el documento ya no existe o no corresponde guardarlo. */
  generar: (db: SupabaseClient, id: string) => Promise<DocumentoDrive | null>;
  /** Si ya se puede guardar. Mientras no, no se sube nada y lo que hubiera en Drive queda como estaba. */
  cerrado?: (db: SupabaseClient, id: string) => Promise<boolean>;
  /** Cómo se llama hoy el PDF: los guardados con un nombre anterior quedan pendientes y se renombran al guardarlos. */
  nombreVigente?: RegExp;
}

const ids = (filas: { id: string }[]) => filas.map((f) => f.id);

/**
 * Documentos que se guardan en Drive, siempre en PDF (el Excel se descarga desde la app). Para sumar uno alcanza con agregarlo acá y llamar a programarEnDrive
 * cada vez que cambia. Cuáles se guardan solos lo dice seGuardaSolo.
 */
export const FUENTES: Partial<Record<TipoDocumento, Fuente>> = {
  presupuesto: {
    tabla: "pres_presupuestos",
    listar: async (db) => ids(await todasLasFilas<{ id: string }>((a, b) => db.from("pres_presupuestos").select("id").order("id").range(a, b))),
    generar: async (db, id) => {
      const { data: p, error } = await db.from("pres_presupuestos").select("*").eq("id", id).maybeSingle();
      if (error) throw new Error(error.message);
      if (!p) return null;
      const d = await datosExportacion(db, id, "ambos", p.tipo === "materiales");
      if (!d) return null;
      const creado = new Date(p.created_at).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
      const nombre = `${d.soloMateriales ? "MATERIALES" : "PRESUPUESTO"} - ${d.titulo} - ${creado}`;
      return {
        obra: d.obra ? { id: p.obra_id, nombre: d.obra } : null,
        archivos: [{ formato: "pdf", nombre, datos: Buffer.from(await presupuestoPdf(d)) }],
      };
    },
    nombreVigente: /^(PRESUPUESTO|MATERIALES) - .+ - \d{4}-\d\d-\d\d\.pdf$/,
  },
  comparativa: {
    tabla: "comp_comparativas",
    // Solo las finalizadas con ganador: mientras se arman no se guarda ningún PDF
    listar: async (db) =>
      ids(await todasLasFilas<{ id: string }>((a, b) =>
        db.from("comp_comparativas").select("id").eq("estado", "finalizada").not("ganador_id", "is", null).order("id").range(a, b),
      )),
    cerrado: async (db, id) => {
      const { data, error } = await db.from("comp_comparativas").select("estado, ganador_id").eq("id", id).maybeSingle();
      if (error) throw new Error(error.message);
      return data?.estado === "finalizada" && !!data.ganador_id;
    },
    generar: async (db, id) => {
      const [r, pdf] = await Promise.all([cargarComparativa(db, id), archivoComparativa(db, id, "pdf")]);
      if (!r || !pdf) return null;
      const { nombre, fecha } = r.comparativa;
      const rubros = generalesDe(r.tareas.filter((t) => t.nombre.trim()), "rubro");
      const rubro = !rubros.length ? "SIN RUBRO" : rubros.length > 2 ? "VARIOS RUBROS" : rubros.join(" y ").toUpperCase();
      return {
        obra: pdf.obra ? { id: pdf.obra_id, nombre: pdf.obra } : null,
        subcarpeta: rubros.length > 1 ? "VARIOS RUBROS" : rubro,
        archivos: [{ formato: "pdf", nombre: `COMPARATIVA - ${rubro} - ${nombre.trim() || "Sin nombre"} - ${fecha}`, datos: pdf.contenido }],
      };
    },
    nombreVigente: /^COMPARATIVA - .+ - \d{4}-\d\d-\d\d\.pdf$/,
  },
  // Un PDF por visita, con todas sus fotos. El id es el de la tanda, o el del informe si es suelto (los más viejos)
  informe: {
    tabla: "informes",
    porTanda: true,
    listar: async (db) => {
      const filas = await todasLasFilas<{ id: string; tanda_id: string | null }>((a, b) =>
        db.from("informes").select("id, tanda_id").eq("tipo", "visita").eq("estado", "listo").order("id").range(a, b),
      );
      return [...new Set(filas.map((i) => i.tanda_id ?? i.id))];
    },
    generar: async (db, id) => {
      const { data: notas, error } = await db
        .from("informes")
        .select("id, obra_id, created_at, tandas(titulo, created_at)")
        .or(`tanda_id.eq.${id},id.eq.${id}`)
        .eq("tipo", "visita")
        .eq("estado", "listo")
        .order("created_at");
      if (error) throw new Error(error.message);
      if (!notas.length) return null;
      const informes = await datosPdf(db, notas.map((n) => n.id));
      const tanda = notas[0].tandas as unknown as { titulo: string | null; created_at: string } | null;
      const titulo = tanda ? (tanda.titulo ?? tituloVisita(informes[0].autor, tanda.created_at)) : informes[0].titulo;
      const { obra, tipo } = informes[0];
      const pdf = await generarDocumento({ tipo, ...(tanda ? { nivel: ETIQUETA_NIVEL.tanda } : {}), titulo, obra, informes });
      return { obra: { id: notas[0].obra_id, nombre: obra }, archivos: [{ formato: "pdf", nombre: titulo, datos: Buffer.from(pdf) }] };
    },
  },
  parte: {
    tabla: "informes",
    listar: async (db) =>
      ids(await todasLasFilas<{ id: string }>((a, b) => db.from("informes").select("id").eq("tipo", "semanal").eq("estado", "listo").order("id").range(a, b))),
    generar: async (db, id) => {
      const { data: i } = await db.from("informes").select("obra_id, tipo, estado").eq("id", id).maybeSingle();
      if (!i || i.tipo !== "semanal" || i.estado !== "listo") return null;
      const [d] = await datosPdf(db, [id]);
      if (!d) return null;
      const pdf = await generarDocumento({ tipo: d.tipo, titulo: d.titulo, obra: d.obra, informes: [d] });
      return { obra: { id: i.obra_id, nombre: d.obra }, archivos: [{ formato: "pdf", nombre: d.titulo, datos: Buffer.from(pdf) }] };
    },
  },
};

export const TIPOS_ACTIVOS = Object.keys(FUENTES) as TipoDocumento[];

/** Documento de Drive en el que sale un informe o parte: su PDF, o el de toda la visita. */
export const documentoDe = (i: { id: string; tipo: string | null; tanda_id: string | null }): [TipoDocumento, string] =>
  i.tipo === "semanal" ? ["parte", i.id] : ["informe", i.tanda_id ?? i.id];
