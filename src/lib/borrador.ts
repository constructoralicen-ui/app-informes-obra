// Guarda en el celular (IndexedDB) las fotos y audios de la carga rápida que todavía no se enviaron,
// para no perderlos si se cierra la app o se corta la señal.

export type MedioGuardado = { blob: Blob; ext: string };
export type ParGuardado = { id: string; foto?: MedioGuardado; audio?: MedioGuardado };
export type Borrador = { pares: ParGuardado[]; notas: string };

const BASE = "informes-obra";
const TABLA = "borrador";

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const req = indexedDB.open(BASE, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(TABLA);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => mal(req.error);
  });
}

export async function leerBorrador(): Promise<Borrador | null> {
  try {
    const db = await abrir();
    return await new Promise((ok) => {
      const req = db.transaction(TABLA).objectStore(TABLA).get("actual");
      req.onsuccess = () => ok((req.result as Borrador) ?? null);
      req.onerror = () => ok(null);
    });
  } catch {
    return null;
  }
}

export async function guardarBorrador(b: Borrador) {
  try {
    const db = await abrir();
    await new Promise<void>((ok) => {
      const tx = db.transaction(TABLA, "readwrite");
      tx.objectStore(TABLA).put(b, "actual");
      tx.oncomplete = () => ok();
      tx.onerror = () => ok();
    });
  } catch {}
}
