"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  function entrar() {
    router.replace("/");
    router.refresh();
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setCargando(true);
    setError(null);
    const { error } = await createClient().auth.signInWithPassword({ email, password: clave });
    setCargando(false);
    if (error) return setError(error.message === "Invalid login credentials" ? "Email o contraseña incorrectos" : error.message);
    entrar();
  }

  async function conHuella() {
    setCargando(true);
    setError(null);
    const { error } = await createClient().auth.signInWithPasskey();
    setCargando(false);
    if (error) {
      const cancelado = "code" in error && (error.code === "ERROR_CEREMONY_ABORTED" || error.name === "NotAllowedError");
      return setError(
        cancelado
          ? "No se completó el ingreso. Si todavía no lo activaste en este dispositivo, entrá con tu contraseña y activalo en 🔒 Ingreso."
          : `No se pudo ingresar con huella/Face ID: ${error.message}`,
      );
    }
    entrar();
  }

  return (
    <div className="mx-auto mt-16 max-w-sm">
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-xl bg-orange-600 text-lg font-bold text-white">IO</div>
        <h1 className="text-2xl font-bold">Informes de obra</h1>
        <p className="text-sm text-slate-500">Ingresá con tu usuario</p>
      </div>
      <form onSubmit={enviar} className="card space-y-4">
        <div>
          <label className="label">Email</label>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label">Contraseña</label>
          <input className="input" type="password" required minLength={6} value={clave} onChange={(e) => setClave(e.target.value)} />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full" disabled={cargando}>
          {cargando ? "Ingresando..." : "Ingresar"}
        </button>
      </form>
      <div className="mt-4 text-center">
        <button type="button" className="btn-secondary w-full" disabled={cargando} onClick={conHuella}>
          🔒 Ingresar con huella, Face ID o PIN
        </button>
        <p className="mt-2 text-xs text-slate-500">Primero hay que activarlo una vez en cada dispositivo, desde 🔒 Ingreso.</p>
      </div>
    </div>
  );
}
