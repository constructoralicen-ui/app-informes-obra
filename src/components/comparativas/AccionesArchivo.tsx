import { CompartirPdf } from "@/components/CompartirPdf";
import { BotonDrive } from "@/components/drive/BotonDrive";

/** Descargar en Excel o PDF y compartir. Las comparativas son de uso interno: siempre llevan "Precios Licen". */
export function AccionesArchivo({ id, bloqueado = false, drive = false }: { id: string; bloqueado?: boolean; drive?: boolean }) {
  return (
    <div className={`flex flex-wrap items-center gap-2 ${bloqueado ? "pointer-events-none opacity-50" : ""}`}>
      <CompartirPdf url={`/api/comparativas/${id}/pdf`} />
      <a href={`/api/comparativas/${id}/excel`} download className="btn-secondary">⬇ Descargar Excel</a>
      {drive && <BotonDrive tipo="comparativa" id={id} />}
    </div>
  );
}
