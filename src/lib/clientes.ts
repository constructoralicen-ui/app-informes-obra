export const CLIENTES = ["SOMRA", "UTHGRA", "OTROS"] as const;
export type Cliente = (typeof CLIENTES)[number];

/** Cliente de una obra según cómo empieza su nombre: SOM..., SMR... y ST THOMAS... = SOMRA, UTH... = UTHGRA, el resto OTROS. */
export function clienteDe(nombre: string): Cliente {
  const n = nombre.trim().toUpperCase();
  if (n.startsWith("SOM") || n.startsWith("SMR") || /^ST\.? THOMAS/.test(n)) return "SOMRA";
  if (n.startsWith("UTH")) return "UTHGRA";
  return "OTROS";
}
