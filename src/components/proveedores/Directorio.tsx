"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { agregarProveedor, guardarProveedor, type ResultadoFicha } from "@/app/configuracion/proveedores/acciones";
import { Aviso } from "@/components/admin/Aviso";
import { CamposFicha, valoresDe } from "@/components/CamposFicha";
import { Ventana } from "@/components/presupuestos/Ventana";
import type { Cambio, CampoFicha, Ficha } from "@/lib/fichas";

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const porNombre = (a: Ficha, b: Ficha) => a.nombre.localeCompare(b.nombre, "es");

/** El valor como se lee en pantalla. */
function textoDe(c: CampoFicha, valor: string | undefined): string {
  if (!valor) return "";
  const opcion = (id: string) => c.opciones.find((o) => o.id === id)?.nombre ?? "";
  switch (c.tipo) {
    case "drop_down": return opcion(valor);
    case "labels": return valor.split(",").map(opcion).join(", ");
    case "checkbox": return "Sí";
    case "date": return valor.split("-").reverse().join("/");
    case "currency": return Number(valor).toLocaleString("es-AR");
    default: return valor;
  }
}

function Valor({ campo, valor }: { campo: CampoFicha; valor: string | undefined }) {
  const texto = textoDe(campo, valor);
  if (!texto) return <span className="text-slate-400">—</span>;
  const enlace =
    campo.tipo === "phone" ? `tel:${texto.replace(/[^\d+]/g, "")}`
    : campo.tipo === "email" ? `mailto:${texto}`
    : campo.tipo === "url" && /^https?:\/\//i.test(texto) ? texto
    : null;
  return enlace ? <a href={enlace} target={campo.tipo === "url" ? "_blank" : undefined} rel="noreferrer" className={`text-celeste hover:underline ${campo.tipo === "phone" ? "whitespace-nowrap" : "break-words"}`}>{texto}</a> : <span className="whitespace-pre-line break-words">{texto}</span>;
}

/** Directorio de proveedores: se lee de ClickUp al entrar y al volver a la pestaña, y lo que se guarda va directo a ClickUp. */
export function Directorio({ campos, fichas: leidas }: { campos: CampoFicha[]; fichas: Ficha[] }) {
  const router = useRouter();
  const [fichas, setFichas] = useState(leidas);
  const [anteriores, setAnteriores] = useState(leidas);
  if (anteriores !== leidas) {
    setAnteriores(leidas);
    setFichas(leidas);
  }
  const [buscar, setBuscar] = useState("");
  const [abierta, setAbierta] = useState<Ficha | "nueva" | null>(null);
  const [resultado, setResultado] = useState<ResultadoFicha | null>(null);
  const [actualizando, actualizar] = useTransition();
  const ultima = useRef(0);

  useEffect(() => {
    ultima.current = Date.now();
    const alVolver = () => {
      // Quien viene de editar en ClickUp ve el cambio sin recargar
      if (document.visibilityState !== "visible" || Date.now() - ultima.current < 10_000) return;
      ultima.current = Date.now();
      actualizar(() => router.refresh());
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [router]);

  // Las columnas vacías en todos los proveedores no se muestran; se completan al editar
  const columnas = useMemo(() => campos.filter((c) => fichas.some((f) => textoDe(c, f.valores[c.id]))), [campos, fichas]);
  const visibles = useMemo(() => {
    const palabras = sinAcentos(buscar).split(/\s+/).filter(Boolean);
    if (!palabras.length) return fichas;
    return fichas.filter((f) => {
      const todo = sinAcentos([f.nombre, ...campos.map((c) => textoDe(c, f.valores[c.id]))].join(" "));
      return palabras.every((p) => todo.includes(p));
    });
  }, [buscar, campos, fichas]);

  const abrir = (f: Ficha | "nueva") => {
    setResultado(null);
    setAbierta(f);
  };
  const alGuardar = (r: ResultadoFicha) => {
    const { ficha } = r;
    if (ficha) setFichas((antes) => [...antes.filter((f) => f.id !== ficha.id), ficha].sort(porNombre));
    if (r.ok) {
      setResultado(r);
      setAbierta(null);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} className="input min-w-52 flex-1" placeholder="Buscar por nombre, rubro, teléfono…" aria-label="Buscar proveedor" />
        <button type="button" className="btn-secondary" disabled={actualizando} onClick={() => actualizar(() => router.refresh())}>{actualizando ? "Actualizando…" : "Actualizar"}</button>
        <button type="button" className="btn-primary" onClick={() => abrir("nueva")}>+ Proveedor</button>
      </div>
      <p className="text-sm text-slate-500">
        {visibles.length === fichas.length ? fichas.length : `${visibles.length} de ${fichas.length}`} {fichas.length === 1 ? "proveedor" : "proveedores"}. Son los mismos datos
        que en ClickUp: lo que cambies acá se cambia allá, y al revés.
      </p>
      {resultado && <Aviso {...resultado} />}

      {!visibles.length ? (
        <p className="card text-sm text-slate-500">{fichas.length ? "Ningún proveedor coincide con la búsqueda." : "El directorio está vacío."}</p>
      ) : (
        <>
          <div className="card hidden max-h-[70vh] overflow-auto p-0 md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-slate-500">
                  <th className="sticky left-0 top-0 z-20 bg-slate-100 px-4 py-2.5">Proveedor</th>
                  {columnas.map((c) => <th key={c.id} className="sticky top-0 z-10 whitespace-nowrap bg-slate-100 px-4 py-2.5">{c.nombre}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibles.map((f) => (
                  <tr key={f.id} className="align-top">
                    <th scope="row" className="sticky left-0 min-w-44 max-w-64 bg-panel px-4 py-2.5">
                      <button type="button" onClick={() => abrir(f)} title="Editar" className="break-words text-left font-semibold hover:text-celeste hover:underline">{f.nombre} <span aria-hidden className="font-normal text-slate-500">✎</span></button>
                    </th>
                    {columnas.map((c) => <td key={c.id} className="max-w-72 px-4 py-2.5"><Valor campo={c} valor={f.valores[c.id]} /></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="space-y-2 md:hidden">
            {visibles.map((f) => (
              <li key={f.id} className="card space-y-2 p-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 break-words font-semibold">{f.nombre}</p>
                  <button type="button" onClick={() => abrir(f)} aria-label={`Editar ${f.nombre}`} className="btn-secondary px-3 py-1.5 text-xs">Editar</button>
                </div>
                <dl className="space-y-1">
                  {columnas.filter((c) => textoDe(c, f.valores[c.id])).map((c) => (
                    <div key={c.id} className="flex gap-2">
                      <dt className="shrink-0 text-slate-500">{c.nombre}:</dt>
                      <dd className="min-w-0"><Valor campo={c} valor={f.valores[c.id]} /></dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}

      {abierta && <FormularioProveedor campos={campos} ficha={abierta === "nueva" ? null : abierta} onCerrar={() => setAbierta(null)} onGuardar={alGuardar} />}
    </section>
  );
}

function FormularioProveedor({ campos, ficha, onCerrar, onGuardar }: {
  campos: CampoFicha[];
  ficha: Ficha | null;
  onCerrar: () => void;
  onGuardar: (r: ResultadoFicha) => void;
}) {
  // Lo último que se sabe de ClickUp: si un guardado quedó a medias, ya no es lo que se abrió
  const [vigente, setVigente] = useState(ficha);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const soloLectura = ficha ? campos.filter((c) => !c.editable && ficha.valores[c.id]) : [];

  const guardar = (datos: FormData) =>
    iniciar(async () => {
      const nombre = String(datos.get("nombre")).trim();
      const escritos = valoresDe(campos, datos);
      let r: ResultadoFicha;
      try {
        if (ficha && vigente) {
          // Solo lo que la persona tocó, comparado con lo que se le mostró
          const cambios: Record<string, Cambio> = {};
          for (const [id, ahora] of Object.entries(escritos))
            if (ahora !== (ficha.valores[id] ?? "")) cambios[id] = { antes: vigente.valores[id] ?? "", ahora };
          const nombreNuevo = nombre !== ficha.nombre.trim() ? { antes: vigente.nombre, ahora: nombre } : null;
          if (!nombreNuevo && !Object.keys(cambios).length) return onCerrar();
          r = await guardarProveedor(ficha.id, nombreNuevo, cambios);
        } else r = await agregarProveedor(nombre, escritos);
      } catch {
        r = { ok: false, mensaje: "No hubo respuesta. Fijate si se guardó antes de probar de nuevo." };
      }
      if (r.ficha) setVigente(r.ficha);
      setError(r.ok ? null : r.mensaje);
      onGuardar(r);
    });

  return (
    <Ventana titulo={ficha?.nombre ?? "Proveedor nuevo"} onCerrar={onCerrar}>
      {/* Sin onReset React vacía el formulario al terminar, también si ClickUp rechazó algún dato */}
      <form className="space-y-3" action={guardar} onReset={(e) => e.preventDefault()}>
        <div>
          <label className="label" htmlFor="proveedor-nombre">Nombre</label>
          <input id="proveedor-nombre" name="nombre" defaultValue={ficha?.nombre} required className="input" />
        </div>
        <CamposFicha campos={campos} valores={ficha?.valores} />
        {soloLectura.length > 0 && (
          <dl className="space-y-1 rounded-xl border border-slate-200 p-3 text-sm">
            <p className="text-xs text-slate-500">Estos datos solo se cambian en ClickUp:</p>
            {soloLectura.map((c) => <div key={c.id} className="flex gap-2"><dt className="text-slate-500">{c.nombre}:</dt><dd>{ficha!.valores[c.id]}</dd></div>)}
          </dl>
        )}
        {error && <Aviso ok={false} mensaje={error} />}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {ficha && <a href={ficha.url} target="_blank" rel="noreferrer" className="mr-auto text-sm text-celeste hover:underline">Abrir en ClickUp</a>}
          <button type="button" className="btn-secondary" onClick={onCerrar}>Cancelar</button>
          <button className="btn-primary" disabled={guardando}>{guardando ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </Ventana>
  );
}
