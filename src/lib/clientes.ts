export const CLIENTES = ["SOMRA", "UTHGRA", "OTROS"] as const;
export type Cliente = (typeof CLIENTES)[number];

/** Cliente de una obra según cómo empieza su nombre: SOM... y SMR... = SOMRA, UTH... = UTHGRA, el resto OTROS. */
export function clienteDe(nombre: string): Cliente {
  const n = nombre.trim().toUpperCase();
  if (n.startsWith("SOM") || n.startsWith("SMR")) return "SOMRA";
  if (n.startsWith("UTH")) return "UTHGRA";
  return "OTROS";
}
