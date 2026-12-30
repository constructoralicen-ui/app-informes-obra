import type { TipoInforme } from "@/lib/tipoInforme";
import type { Nivel, Perfil } from "@/lib/tipos";

export type Sector = "informes" | "partes" | "presupuestos" | "precios";

/** Sectores de la app que el administrador habilita a cada usuario, con lo que permite cada nivel. */
export const SECTORES: { clave: Sector; nombre: string; lectura: string; edicion: string }[] = [
  { clave: "informes", nombre: "Informes de visita", lectura: "Ver y descargar informes", edicion: "Cargar, editar y enviar a ClickUp" },
  { clave: "partes", nombre: "Partes semanales", lectura: "Ver y descargar partes", edicion: "Cargar y editar partes" },
  { clave: "presupuestos", nombre: "Presupuestos y comparativas", lectura: "Ver y descargar presupuestos y comparativas", edicion: "Armar y modificar presupuestos y comparativas" },
  { clave: "precios", nombre: "Precios", lectura: "Consultar precios", edicion: "Además, modificar precios y aprobar lo nuevo desde Configuración" },
];

export const sectorDe = (tipo: TipoInforme): Sector => (tipo === "semanal" ? "partes" : "informes");

/** Acceso del usuario a un sector. El administrador entra a todo. */
export function accesoA(perfil: Perfil | null, sector: Sector): Nivel {
  if (!perfil) return "ninguno";
  if (perfil.rol === "admin") return "edicion";
  // Sin la migración 020 las columnas no existen: vale lo que podía hacer cada uno hasta entonces
  return perfil[`acceso_${sector}`] ?? (sector !== "precios" || perfil.pres_admin ? "edicion" : "lectura");
}

export const puedeVer = (perfil: Perfil | null, sector: Sector) => accesoA(perfil, sector) !== "ninguno";
export const puedeEditar = (perfil: Perfil | null, sector: Sector) => accesoA(perfil, sector) === "edicion";
export const puedeVerObras = (perfil: Perfil | null) => puedeVer(perfil, "informes") || puedeVer(perfil, "partes");

/** Para los accesos del inicio: si el usuario entra a la página de ese enlace. */
export function puedeVerEnlace(perfil: Perfil | null, href: string) {
  if (href.startsWith("/informes/nuevo")) return puedeEditar(perfil, href.includes("tipo=semanal") ? "partes" : "informes");
  if (href.startsWith("/obras")) return puedeVerObras(perfil);
  if (href.startsWith("/presupuestos/precios")) return puedeVer(perfil, "precios");
  if (href.startsWith("/presupuestos") || href.startsWith("/comparativas")) return puedeVer(perfil, "presupuestos");
  if (href.startsWith("/honorarios")) return perfil?.rol === "admin";
  return true;
}
