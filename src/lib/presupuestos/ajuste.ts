/** A cuántos precios llegó un ajuste. Los del preciario pasan a sus tareas sin ajustarse otra vez. */
export function detalleAjuste(a: { materiales_afectados: number; tareas_recalculadas: number; tareas_afectadas: number }) {
  const partes = [];
  if (a.materiales_afectados) partes.push(`${a.materiales_afectados} materiales del preciario`);
  if (a.tareas_recalculadas) partes.push(`${a.tareas_recalculadas} tareas que toman esos precios`);
  if (a.tareas_afectadas) partes.push(`${a.tareas_afectadas} tareas con precio propio o mano de obra`);
  return partes.join(" · ") || "ningún precio cambió";
}
