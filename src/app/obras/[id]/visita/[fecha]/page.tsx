import { redirect } from "next/navigation";

/** Dirección vieja del informe del día: ahora todo está en /obras/[id]/ver. */
export default async function VisitaPage({ params }: PageProps<"/obras/[id]/visita/[fecha]">) {
  const { id, fecha } = await params;
  redirect(`/obras/${id}/ver?dia=${encodeURIComponent(fecha)}`);
}
