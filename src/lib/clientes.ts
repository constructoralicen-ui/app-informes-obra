export const CLIENTES = ["SOMRA", "UTHGRA", "OTROS"] as const;
export type Cliente = (typeof CLIENTES)[number];

/** Cliente de una obra según cómo empieza su nombre: SOM..., SMR... y ST THOMAS... = SOMRA, UTH... = UTHGRA, el resto OTROS. */
export function clienteDe(nombre: string): Cliente {
  const n = nombre.trim().toUpperCase();
  if (n.startsWith("SOM") || n.startsWith("SMR") || /^ST\.? THOMAS/.test(n)) return "SOMRA";
  if (n.startsWith("UTH")) return "UTHGRA";
  return "OTROS";
}

/** Las obras agrupadas por cliente, sin los clientes que no tienen ninguna. */
export const porCliente = <T extends { nombre: string }>(obras: T[]) =>
  CLIENTES.map((cliente) => ({ cliente, lista: obras.filter((o) => clienteDe(o.nombre) === cliente) })).filter((g) => g.lista.length);
