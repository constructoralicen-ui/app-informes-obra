import type { Prioridad } from "@/lib/tipos";

const ZONA = "America/Argentina/Buenos_Aires";
const ORDEN: Prioridad[] = ["urgente", "alta", "normal", "baja"];

/** 2026-12-18T... → "18/12/2026" (hora de Argentina) */
export const fechaCorta = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: ZONA }).split("-").reverse().join("/");

/** La prioridad más alta de una lista, o null si está vacía. */
export function prioridadMaxima(lista: Prioridad[]): Prioridad | null {
  return ORDEN.find((p) => lista.includes(p)) ?? null;
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** "Informe de visita (Encargado) - 18/12/2026": tarea que agrupa la tanda (o el informe suelto). */
export const tituloVisita = (encargado: string, iso: string) => `Informe de visita (${encargado}) - ${fechaCorta(iso)}`;

/** "Parte semanal - Obra - 18/12/2026" */
export const tituloParte = (obra: string, iso: string) => ["Parte semanal", obra, fechaCorta(iso)].filter(Boolean).join(" - ");

/** "Foto 2 (Encargado) - Alta": cada foto de la tanda con sus tareas. */
export function tituloFoto(etiqueta: string, encargado: string, prioridad: Prioridad | null) {
  return `${etiqueta} (${encargado})${prioridad ? ` - ${mayuscula(prioridad)}` : ""}`;
}

/** Fecha y hora de Argentina, ej. "22 dic 2026, 15:40". */
export const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString("es-AR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });
