/** Trae un PDF de la app como archivo, con el nombre que le pone el servidor. */
export async function obtenerPdf(url: string, signal?: AbortSignal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("No se pudo generar el PDF");
  const nombre = res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "informe.pdf";
  return new File([await res.blob()], nombre, { type: "application/pdf" });
}

export function bajar(archivo: File) {
  const url = URL.createObjectURL(archivo);
  const a = document.createElement("a");
  a.href = url;
  a.download = archivo.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
