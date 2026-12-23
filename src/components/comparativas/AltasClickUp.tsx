import { Suspense } from "react";
import Link from "next/link";
import { requerirBackPresupuestos } from "@/lib/auth";
import { camposEditables, obtenerCampos, opcionesDe } from "@/lib/clickup";
import { listaDirectorio, type TipoAlta } from "@/lib/comparativas/clickup";
import { Altas, type Alta, type CampoFicha } from "./Altas";

interface AltaDB {
  id: string;
  tipo: TipoAlta;
  nombre: string;
  parecido: string | null;
  comparado: boolean;
  created_at: string;
  comparativa_id: string | null;
  comp_comparativas: { nombre: string } | null;
  obras: { nombre: string } | null;
  profiles: { nombre: string | null; email: string } | null;
}

/** Apartados de Tareas Nuevas: contratistas y proveedores de las comparativas que no están en ClickUp. */
export function AltasClickUp() {
  return <Suspense><Contenido /></Suspense>;
}

async function Contenido() {
  const { supabase, perfil } = await requerirBackPresupuestos();
  const [{ data, error }, lista] = await Promise.all([
    supabase
      .from("comp_altas_clickup")
      .select("id, tipo, nombre, parecido, comparado, created_at, comparativa_id, comp_comparativas(nombre), obras(nombre), profiles(nombre, email)")
      .eq("estado", "pendiente")
      .order("created_at", { ascending: false })
      .returns<AltaDB[]>(),
    listaDirectorio(supabase),
  ]);
  if (error) return null; // sin la migración 026 todavía no hay comparativas
  const altas = (tipo: TipoAlta): Alta[] =>
    data.filter((a) => a.tipo === tipo).map((a) => ({
      id: a.id,
      nombre: a.nombre,
      parecido: a.parecido,
      comparado: a.comparado,
      comparativaId: a.comparativa_id,
      detalle: [a.comp_comparativas?.nombre, a.obras?.nombre, a.profiles?.nombre ?? a.profiles?.email].filter(Boolean).join(" · "),
    }));

  let campos: CampoFicha[] = [];
  let problema: string | null = null;
  if (altas("proveedor").length && lista) {
    try {
      campos = camposEditables(await obtenerCampos(lista)).map((c) => ({ id: c.id, nombre: c.name, tipo: c.type, opciones: opcionesDe(c) }));
    } catch {
      problema = "ClickUp no respondió: por ahora solo se puede cargar el nombre.";
    }
  }

  return (
    <>
      <Altas tipo="contratista" titulo="Contratistas nuevos de ClickUp" altas={altas("contratista")} campos={[]}>
        Ganaron una comparativa y no están en el desplegable de contratistas. ClickUp no permite que una app agregue opciones a un
        desplegable: copiá el nombre, agregalo en ClickUp editando ese campo, y después tocá <b>Comprobar en ClickUp</b>.
      </Altas>
      <Altas tipo="proveedor" titulo="Proveedores nuevos a agregar a ClickUp" altas={altas("proveedor")} campos={campos} sinDirectorio={!lista}>
        {lista ? (
          <>Cotizaron en una comparativa y no están en el directorio. Cargá sus datos y subilos. {problema}</>
        ) : (
          <>
            Falta decirle a la app qué lista de ClickUp es el directorio de proveedores.{" "}
            {perfil.rol === "admin" ? <Link href="/admin/clickup" className="text-celeste hover:underline">Vincularla en Administración</Link> : "La vincula el administrador, en Administración > ClickUp."}
          </>
        )}
      </Altas>
    </>
  );
}
