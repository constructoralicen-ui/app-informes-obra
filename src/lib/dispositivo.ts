import { headers } from "next/headers";

/**
 * true si la página se abre desde un celular (navegador o app instalada).
 * Las tablets y las computadoras cuentan como web, aunque la ventana sea angosta.
 */
export async function esCelular() {
  const ua = (await headers()).get("user-agent") ?? "";
  return /Mobi|iPhone|iPod/i.test(ua) && !/iPad/i.test(ua);
}
