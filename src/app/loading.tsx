import { AnchoCompleto } from "@/components/AnchoCompleto";
import Cargando from "@/components/Cargando";

/** Las secciones con su propio layout ya tienen el ancho puesto y usan `Cargando` directo. */
export default function CargandoInicio() {
  return <AnchoCompleto><Cargando /></AnchoCompleto>;
}
