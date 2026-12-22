"use client";

import { useState, useTransition } from "react";
import { guardarUsuario, type Resultado } from "@/app/acciones";
import { SECTORES, accesoA, type Sector } from "@/lib/permisos";
import type { Nivel, Perfil, Rol } from "@/lib/tipos";
import { Aviso } from "./Aviso";

const NIVELES: { nivel: Nivel; nombre: string; activo: string }[] = [
  { nivel: "ninguno", nombre: "Sin acceso", activo: "bg-slate-300 text-slate-900" },
  { nivel: "lectura", nombre: "Solo lectura", activo: "bg-navy text-white" },
  { nivel: "edicion", nombre: "Edición", activo: "bg-teal-600 text-slate-50" },
];

/** Tres opciones: sin acceso, solo lectura o edición. Con valor null (varias obras distintas) no marca ninguna. */
function SelectorNivel({ etiqueta, valor, onCambio }: { etiqueta: string; valor: Nivel | null; onCambio: (n: Nivel) => void }) {
  return (
    <div role="group" aria-label={etiqueta} className="grid w-full shrink-0 grid-cols-3 gap-1 rounded-xl bg-slate-50 p-1 sm:w-80">
      {NIVELES.map((n) => (
        <button
          key={n.nivel}
          type="button"
          aria-pressed={valor === n.nivel}
          onClick={() => onCambio(n.nivel)}
          className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition ${valor === n.nivel ? n.activo : "text-slate-500 hover:bg-slate-100"}`}
        >
          {n.nombre}
        </button>
      ))}
    </div>
  );
}

interface Props {
  usuario: Perfil;
  obras: { cliente: string; lista: { id: string; nombre: string; activa: boolean }[] }[];
  /** Obras a las que entra hoy; las que no están son "sin acceso". */
  permisos: Record<string, Nivel>;
}

/** Un usuario: sus datos, los sectores de la app que usa y las obras a las que entra. */
export function PermisosUsuario({ usuario: u, obras, permisos }: Props) {
  const conSectores = u.acceso_precios !== undefined;
  const [nombre, setNombre] = useState(u.nombre ?? "");
  const [rol, setRol] = useState<Rol>(u.rol);
  const [clickup, setClickup] = useState(u.clickup_user_id ?? "");
  const [sectores, setSectores] = useState(
    () => Object.fromEntries(SECTORES.map((s) => [s.clave, accesoA({ ...u, rol: "usuario" }, s.clave)])) as Record<Sector, Nivel>,
  );
  // Solo lo que se tocó y todavía no se guardó
  const [cambios, setCambios] = useState<Record<string, Nivel>>({});
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [guardando, iniciar] = useTransition();

  const guardado = (id: string): Nivel => permisos[id] ?? "ninguno";
  const nivelDe = (id: string) => cambios[id] ?? guardado(id);
  const cambiarObras = (ids: string[], n: Nivel) => {
    setResultado(null);
    setCambios((c) => ({ ...c, ...Object.fromEntries(ids.map((id) => [id, n])) }));
  };
  const todas = obras.flatMap((g) => g.lista);
  const conAcceso = todas.filter((o) => nivelDe(o.id) !== "ninguno").length;

  function guardar() {
    setResultado(null);
    iniciar(async () => {
      try {
        const r = await guardarUsuario(u.id, {
          nombre,
          rol,
          clickup_user_id: clickup,
          sectores: conSectores ? sectores : null,
          obras: Object.entries(cambios).filter(([id, n]) => n !== guardado(id)).map(([obra_id, nivel]) => ({ obra_id, nivel })),
        });
        setResultado(r);
        if (r.ok) setCambios({});
      } catch {
        setResultado({ ok: false, mensaje: "No se pudo guardar. Revisá la conexión y probá de nuevo." });
      }
    });
  }

  return (
    <details className="card group/usu py-3">
      <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
        <span className="text-slate-500 transition-transform group-open/usu:rotate-90">▶</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{u.nombre ?? u.email}</span>
          <span className="block truncate text-xs text-slate-500">{u.email}</span>
        </span>
        <span className="shrink-0 text-xs text-slate-500">
          {u.rol === "admin" ? "Administrador" : `${conAcceso} ${conAcceso === 1 ? "obra" : "obras"}`}
        </span>
      </summary>

      <div className="mt-4 space-y-6">
        <div className="grid gap-3 sm:grid-cols-3">
          <label><span className="label">Nombre</span><input value={nombre} onChange={(e) => setNombre(e.target.value)} className="input" /></label>
          <label>
            <span className="label">Rol</span>
            <select value={rol} onChange={(e) => setRol(e.target.value as Rol)} className="input">
              <option value="usuario">Usuario</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
          <label><span className="label">ID usuario ClickUp</span><input value={clickup} onChange={(e) => setClickup(e.target.value)} className="input" /></label>
        </div>

        {rol === "admin" ? (
          <p className="text-sm text-slate-500">Los administradores ven y editan todas las obras y todos los sectores.</p>
        ) : (
          <>
            <div>
              <h3 className="font-semibold">Sectores de la app</h3>
              {conSectores ? (
                <div className="divide-y divide-slate-200">
                  {SECTORES.map((s) => (
                    <div key={s.clave} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 sm:flex-nowrap">
                      <div className="min-w-0 flex-1 basis-60">
                        <p className="text-sm font-semibold">{s.nombre}</p>
                        <p className="text-xs text-slate-500">{sectores[s.clave] === "ninguno" ? "No ve este sector" : s[sectores[s.clave] as "lectura" | "edicion"]}</p>
                      </div>
                      <SelectorNivel
                        etiqueta={s.nombre}
                        valor={sectores[s.clave]}
                        onCambio={(n) => {
                          setResultado(null);
                          setSectores((x) => ({ ...x, [s.clave]: n }));
                        }}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-sm text-amber-700">Para elegir los sectores falta ejecutar la migración 020 en Supabase.</p>
              )}
            </div>

            <div className="space-y-2">
              <div>
                <h3 className="font-semibold">Obras</h3>
                <p className="text-xs text-slate-500">En solo lectura ve los informes y partes de la obra pero no los carga ni los modifica. Con los botones del cliente cambiás todas sus obras juntas.</p>
              </div>
              {obras.map(({ cliente, lista }) => {
                const niveles = new Set(lista.map((o) => nivelDe(o.id)));
                const n = lista.filter((o) => nivelDe(o.id) !== "ninguno").length;
                return (
                  <details key={cliente} className="group/cli rounded-xl border border-slate-200">
                    <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-navy px-4 py-2.5 text-white [&::-webkit-details-marker]:hidden">
                      <span className="transition-transform group-open/cli:rotate-90">▶</span>
                      <span className="flex-1 font-semibold">{cliente}</span>
                      <span className="text-xs text-white/70">{n} de {lista.length} con acceso</span>
                    </summary>
                    <div className="divide-y divide-slate-200 px-4">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 sm:flex-nowrap">
                        <span className="min-w-0 flex-1 basis-60 text-sm font-semibold">Todas las obras de {cliente}</span>
                        <SelectorNivel etiqueta={`Todas las obras de ${cliente}`} valor={niveles.size === 1 ? [...niveles][0] : null} onCambio={(x) => cambiarObras(lista.map((o) => o.id), x)} />
                      </div>
                      {lista.map((o) => (
                        <div key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2 sm:flex-nowrap">
                          <span className="min-w-0 flex-1 basis-60 text-sm">{o.nombre} {!o.activa && <span className="text-xs text-slate-400">(archivada)</span>}</span>
                          <SelectorNivel etiqueta={o.nombre} valor={nivelDe(o.id)} onCambio={(x) => cambiarObras([o.id], x)} />
                        </div>
                      ))}
                    </div>
                  </details>
                );
              })}
            </div>
          </>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={guardar} disabled={guardando} className="btn-primary">{guardando ? "Guardando…" : "Guardar"}</button>
          {resultado && <Aviso {...resultado} />}
        </div>
      </div>
    </details>
  );
}
