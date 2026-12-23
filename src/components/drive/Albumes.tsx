"use client";

import { useState, useTransition } from "react";
import { crearAlbumDeObra, renombrarAlbumDeObra } from "@/app/configuracion/google-fotos/acciones";
import type { Resultado } from "@/app/acciones";
import { Aviso } from "@/components/admin/Aviso";

export interface ObraAlbum {
  id: string;
  nombre: string;
  activa: boolean;
  album: { titulo: string; enlace: string | null } | null;
}

const SIN_CONEXION: Resultado = { ok: false, mensaje: "No se pudo completar. Revisá la conexión y probá de nuevo." };

/** Una obra con su álbum de Google Fotos. */
export function AlbumObra({ obra }: { obra: ObraAlbum }) {
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [creando, iniciar] = useTransition();

  const crear = (otro: boolean) =>
    iniciar(async () => {
      setResultado(null);
      setResultado(await crearAlbumDeObra(obra.id, otro).catch(() => SIN_CONEXION));
    });

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
      <span className="min-w-48 flex-1 break-words text-sm">
        <b>{obra.nombre}</b> {!obra.activa && <span className="text-xs text-slate-400">(archivada)</span>}{" "}
        {obra.album ? <span className="text-xs text-emerald-700">✓ con álbum</span> : <span className="text-xs text-amber-600">sin álbum</span>}
      </span>
      {obra.album?.enlace && <a href={obra.album.enlace} target="_blank" rel="noreferrer" className="btn-secondary py-2">Abrir álbum ↗</a>}
      {obra.album ? (
        <button
          type="button"
          disabled={creando}
          className="text-xs text-slate-500 underline disabled:opacity-40"
          onClick={() => confirm("¿Crear otro álbum? Usalo solo si borraste el anterior en Google Fotos. Las fotos nuevas van a ir al nuevo.") && crear(true)}
        >
          {creando ? "Creando…" : "Crear otro"}
        </button>
      ) : (
        <button type="button" disabled={creando} className="btn-secondary py-2 disabled:opacity-40" onClick={() => crear(false)}>
          {creando ? "Creando…" : "Crear álbum"}
        </button>
      )}
      {resultado && <Aviso {...resultado} className="basis-full" />}
    </div>
  );
}

type Obras = Pick<ObraAlbum, "id" | "nombre">[];

/** Botón que hace algo con cada obra, de a una, y se frena en el primer error. */
function PorObra({ obras, texto, haciendo, listo, accion }: {
  obras: Obras;
  texto: string;
  haciendo: string;
  listo: (n: number) => string;
  accion: (id: string) => Promise<Resultado>;
}) {
  const [avance, setAvance] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  if (!obras.length && !resultado && !avance) return null;

  async function hacer() {
    setResultado(null);
    let hechos = 0;
    for (const o of obras) {
      setAvance(`${haciendo} ${hechos + 1} de ${obras.length}: ${o.nombre}`);
      const r = await accion(o.id).catch(() => SIN_CONEXION);
      if (!r.ok) {
        setAvance(null);
        return setResultado({ ok: false, mensaje: `${o.nombre}: ${r.mensaje}` });
      }
      hechos++;
    }
    setAvance(null);
    setResultado({ ok: true, mensaje: listo(hechos) });
  }

  return (
    <div className="space-y-2">
      {(obras.length > 0 || avance) && (
        <button type="button" className="btn-primary" disabled={!!avance} onClick={hacer}>{avance ?? `${texto} (${obras.length})`}</button>
      )}
      {resultado && <Aviso {...resultado} />}
    </div>
  );
}

/** Crea los álbumes de las obras activas que no tienen. */
export const CrearFaltantes = ({ obras }: { obras: Obras }) => (
  <PorObra obras={obras} texto="Crear los álbumes que faltan" haciendo="Creando" accion={(id) => crearAlbumDeObra(id)}
    listo={(n) => (n === 1 ? "Se creó 1 álbum." : `Se crearon ${n} álbumes.`)} />
);

/** Deja los álbumes solo con el nombre de su obra. */
export const RenombrarAlbumes = ({ obras }: { obras: Obras }) => (
  <PorObra obras={obras} texto="Dejar los álbumes solo con el nombre de la obra" haciendo="Cambiando" accion={renombrarAlbumDeObra}
    listo={(n) => (n === 1 ? "Se cambió el nombre de 1 álbum." : `Se cambió el nombre de ${n} álbumes.`)} />
);
