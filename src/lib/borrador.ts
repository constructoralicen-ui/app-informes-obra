// Guarda en el celular (IndexedDB) las fotos y audios de una carga que todavía no se enviaron,
// para no perderlos si se cierra la app o se corta la señal.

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

/** Devuelve si se pudo guardar (el dispositivo puede no tener lugar). Guarda cualquier carga sin enviar bajo una clave (por ejemplo la carga de una obra). */
export async function guardarCarga(clave: string, valor: unknown): Promise<boolean> {
  try {
    const db = await abrir();
    return await new Promise((ok) => {
      const tx = db.transaction(TABLA, "readwrite");
      if (valor == null) tx.objectStore(TABLA).delete(clave);
      else tx.objectStore(TABLA).put(valor, clave);
      tx.oncomplete = () => ok(true);
      tx.onerror = tx.onabort = () => ok(false);
    });
  } catch {
    return false;
  }
}

export async function leerCarga<T>(clave: string): Promise<T | null> {
  try {
    const db = await abrir();
    return await new Promise((ok) => {
      const req = db.transaction(TABLA).objectStore(TABLA).get(clave);
      req.onsuccess = () => ok((req.result as T) ?? null);
      req.onerror = () => ok(null);
    });
  } catch {
    return null;
  }
}
