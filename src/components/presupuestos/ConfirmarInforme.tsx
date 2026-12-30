"use client";

import type { ComponentProps } from "react";
import { confirmarPresupuesto } from "@/app/informes/[id]/presupuesto/acciones";
import type { Sugerencia } from "@/lib/presupuestos/sugerir";
import { ConfirmarTareas } from "./ConfirmarTareas";

type Props = { informeId: string } & Pick<ComponentProps<typeof ConfirmarTareas>, "tipo" | "tituloInicial" | "iniciales" | "rubros" | "consumos">;

/** Tareas de un informe que pasan a un presupuesto o a un listado de materiales. */
export function ConfirmarInforme({ informeId, ...resto }: Props) {
  return (
    <ConfirmarTareas
      {...resto}
      fuente="informe"
      sugerirAlEntrar
      sugerencias={async (_ids, signal) => {
        const r = await fetch(`/api/informes/${informeId}/sugerencias`, { method: "POST", signal });
        if (!r.ok) throw new Error();
        return ((await r.json()) as { sugerencias: Record<string, Sugerencia> }).sugerencias;
      }}
      guardar={(d) => confirmarPresupuesto(informeId, d)}
      destino={(id) => `/informes/${informeId}?presupuesto=${id}#presupuestos`}
    />
  );
}
