import { requerirAdmin } from "@/lib/auth";
import { ArchivoEsperado } from "@/components/importar/ArchivoEsperado";
import { ImportarGuia } from "@/components/ImportarGuia";
import { fechaHora } from "@/lib/titulos";

export default async function ImportarGuiaPage() {
  const { supabase } = await requerirAdmin();
  const { data: importada } = await supabase.from("ajustes").select("valor").eq("clave", "guia_importada").maybeSingle();
  return (
    <div className="space-y-4">
      <ArchivoEsperado
        titulo="Guía de lenguaje de obra"
        resumen="El Excel que le enseña a la IA cómo se habla en obra. No lleva precios (.xlsx)."
        contiene={[
          { nombre: "Hojas Obras, SubObras, Rubros, Encargados y Unidades", detalle: "cómo se llama cada cosa en ClickUp y cómo le dicen en obra" },
          { nombre: "Hoja Glosario", detalle: "cómo se dice y cómo se escribe cada tarea. También se puede subir un Excel solo con esta hoja" },
          { nombre: "Columnas Mail y Contraseña en Encargados", detalle: "opcionales. Con el mail, los informes quedan a su nombre; con las dos, se crea el usuario de quien no tenga (la contraseña no se guarda en la app)" },
        ]}
        actualiza="Las indicaciones de la IA para los informes, las listas desplegables de las tareas (SubObra, Rubro, Unidad, Encargado) y la lista de ClickUp de cada obra. Reemplaza la guía anterior; tus indicaciones escritas a mano no se tocan."
        ultima={importada?.valor ? fechaHora(importada.valor) : null}
      />
      <ImportarGuia />
    </div>
  );
}
