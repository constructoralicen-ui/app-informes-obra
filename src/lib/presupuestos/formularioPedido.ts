import { cache } from "react";

/**
 * Definición del formulario "Pedidos de Materiales", la misma que lee la página pública de ClickUp.
 * Hace falta porque ClickUp solo precarga un desplegable si el valor es idéntico a una de sus opciones.
 */
const EQUIPO = "90132356183";
const RUTA = `/ui/v3/workspaces/${EQUIPO}/forms/2ky4x72q-14093?token=BPBC4U0S9H1WYMF9VT`;

interface CampoFormulario {
  display_name?: string;
  custom_field?: { type_config?: { options?: { name?: string }[] } };
}

async function leer<T>(url: string): Promise<T> {
  const r = await fetch(url, { next: { revalidate: 60 * 60 }, signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error(`ClickUp respondió ${r.status}`);
  return (await r.json()) as T;
}

/** Opciones de cada desplegable por título de pregunta; null si ClickUp no contesta (no es una API documentada). */
export const opcionesFormulario = cache(async (): Promise<Map<string, string[]> | null> => {
  try {
    // ClickUp reparte las cuentas en varios servidores: primero se pregunta en cuál está esta
    const { appEnvironment } = await leer<{ appEnvironment: { apiUrlBase: string } }>(`https://id.app.clickup.com/shard/v1/handshake/${EQUIPO}`);
    const { form } = await leer<{ form: { form_settings: { fields: CampoFormulario[] } } }>(`${appEnvironment.apiUrlBase}${RUTA}`);
    return new Map(
      form.form_settings.fields.map((c) => [
        c.display_name ?? "",
        (c.custom_field?.type_config?.options ?? []).flatMap((o) => (o.name ? [o.name] : [])),
      ]),
    );
  } catch (e) {
    console.error("No se pudo leer el formulario de pedidos de ClickUp", e);
    return null;
  }
});
