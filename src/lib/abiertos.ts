// Lo que se está armando en este dispositivo y todavía no se cerró, para ofrecer seguirlo desde el inicio.

const CLAVE = "licen-abiertos";
const DIAS = 15;

export interface Abierto {
  href: string;
  texto: string;
  hora: number;
}

export function leerAbiertos(): Abierto[] {
  try {
    const lista = JSON.parse(localStorage.getItem(CLAVE) ?? "[]") as Abierto[];
    return lista.filter((a) => Date.now() - a.hora < DIAS * 86400000);
  } catch {
    return [];
  }
}

const escribir = (lista: Abierto[]) => {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(lista.slice(0, 10)));
  } catch {}
};
export const anotarAbierto = (href: string, texto: string) => escribir([{ href, texto, hora: Date.now() }, ...leerAbiertos().filter((a) => a.href !== href)]);
export const quitarAbierto = (href: string) => escribir(leerAbiertos().filter((a) => a.href !== href));
