import { requerirUsuario } from "@/lib/auth";
import { IngresoSeguro } from "@/components/IngresoSeguro";

export default async function SeguridadPage() {
  await requerirUsuario();
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold">🔒 Ingreso con huella, Face ID o PIN</h1>
      <div className="card space-y-2 text-sm text-slate-600">
        <p>
          Activalo una vez en cada celular o computadora. Después vas a poder entrar sin escribir la contraseña:
          en el celular con tu huella o Face ID, y en la PC con el PIN o la huella de Windows (o del Mac).
        </p>
        <p>
          Tu huella y tu cara nunca salen del dispositivo: el celular solo le confirma a la app que sos vos.
          Lo que se guarda es una llave que sirve únicamente para esta app, así que no afecta a ninguna otra
          aplicación que use huella o Face ID.
        </p>
      </div>
      <IngresoSeguro />
    </div>
  );
}
