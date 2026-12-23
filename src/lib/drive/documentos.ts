import type { SupabaseClient } from "@supabase/supabase-js";
import { cargarComparativa } from "@/lib/comparativas/datos";
import { archivoComparativa } from "@/lib/comparativas/exportar";
import { datosPdf } from "@/lib/niveles";
import { generarDocumento } from "@/lib/pdf-documento";
import { todasLasFilas } from "@/lib/presupuestos/datos";
import { datosExportacion, presupuestoExcel } from "@/lib/presupuestos/exportar";
import { presupuestoPdf } from "@/lib/presupuestos/pdf";
import type { Formato, TipoDocumento } from "./tipos";

export const MIME: Record<Formato, string> = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export interface DocumentoDrive {
  /** Obra a la que pertenece: define la subcarpeta. Sin id, una obra que no está en la app. */
  obra: { id: string | null; nombre: string } | null;
  archivos: { formato: Formato; nombre: string; datos: Buffer }[];
}

interface Fuente {
  /** Tabla del documento. Quien puede leer la fila con sus permisos puede pedir el enlace de Drive. */
  tabla: string;
  /** Ids de todo lo que se guarda en Drive. */
  listar: (db: SupabaseClient) => Promise<string[]>;
  /** Arma los archivos de hoy; null si el documento ya no existe o no corresponde guardarlo. */
  generar: (db: SupabaseClient, id: string) => Promise<DocumentoDrive | null>;
}

const ids = (filas: { id: string }[]) => filas.map((f) => f.id);

/**
 * Documentos que se guardan en Drive. Para sumar uno alcanza con agregarlo acá y llamar a programarEnDrive
 * cada vez que cambia.
 */
export const FUENTES: Partial<Record<TipoDocumento, Fuente>> = {
  presupuesto: {
    tabla: "pres_presupuestos",
    listar: async (db) => ids(await todasLasFilas<{ id: string }>((a, b) => db.from("pres_presupuestos").select("id").order("id").range(a, b))),
    generar: async (db, id) => {
      const { data: p } = await db.from("pres_presupuestos").select("*").eq("id", id).maybeSingle();
      if (!p) return null;
      const d = await datosExportacion(db, id, "ambos", p.tipo === "materiales");
      if (!d) return null;
      const nombre = `${d.soloMateriales ? "Materiales" : "Presupuesto"} - ${d.titulo}`;
      const [pdf, xlsx] = await Promise.all([presupuestoPdf(d), presupuestoExcel(d)]);
      return {
        obra: d.obra ? { id: p.obra_id, nombre: d.obra } : null,
        archivos: [
          { formato: "pdf", nombre, datos: Buffer.from(pdf) },
          { formato: "xlsx", nombre, datos: Buffer.from(new Uint8Array(xlsx)) },
        ],
      };
    },
  },
  comparativa: {
    tabla: "comp_comparativas",
    listar: async (db) => ids(await todasLasFilas<{ id: string }>((a, b) => db.from("comp_comparativas").select("id").order("id").range(a, b))),
    generar: async (db, id) => {
      // El PDF es el que se comparte: va sin los precios internos. El Excel los trae y lo dice en el nombre
      const [r, pdf, xlsx] = await Promise.all([
        cargarComparativa(db, id),
        archivoComparativa(db, id, "pdf", { conLicen: false }),
        archivoComparativa(db, id, "excel"),
      ]);
      if (!r || !pdf || !xlsx) return null;
      const nombre = r.comparativa.nombre;
      return {
        obra: pdf.obra ? { id: pdf.obra_id, nombre: pdf.obra } : null,
        archivos: [
          { formato: "pdf", nombre, datos: pdf.contenido },
          { formato: "xlsx", nombre: `${nombre} (con Precios Licen)`, datos: xlsx.contenido },
        ],
      };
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
