import { requerirBackPresupuestos } from "@/lib/auth";
import { ArchivoEsperado } from "@/components/importar/ArchivoEsperado";
import { ImportarPreciario } from "@/components/presupuestos/ImportarPreciario";

export default async function ImportarPreciarioPage() {
  await requerirBackPresupuestos();
  return (
    <div className="space-y-4">
      <ArchivoEsperado
        resumen="Un Excel solo con precios de materiales, para actualizarlos sin tocar las tareas (.xlsx o .xlsm)."
        contiene={[
          { nombre: "Columnas MATERIAL (o DESCRIPCIÓN) y PRECIO", detalle: "tienen que estar en la fila de encabezados" },
          { nombre: "Columnas CÓDIGO, RUBRO, UNIDAD y PROVEEDOR", detalle: "si están, también se usan" },
        ]}
        actualiza="El preciario de materiales y el costo de los listados de materiales. Los materiales se reconocen por nombre y unidad (también por los nombres que tuvieron antes) o por código."
        modelos={[{ href: "/api/presupuestos/preciario/excel", texto: "Descargar el actual" }]}
      />
      <ImportarPreciario />
    </div>
  );
}
