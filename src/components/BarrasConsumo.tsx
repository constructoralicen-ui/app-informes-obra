import type { SupabaseClient } from "@supabase/supabase-js";
import { guardarCredito } from "@/app/acciones";
import { leerCredito, type Credito } from "@/lib/consumo";

/** Límites del plan gratis de Supabase. */
const LIMITE_ARCHIVOS = 1024 ** 3; // 1 GB de fotos y audios
const LIMITE_BASE = 500 * 1024 ** 2; // 500 MB de base de datos
/** Lo que Licen cargó al empezar (5 USD en cada una), hasta que escriba el saldo actual. */
const CREDITO_INICIAL: Credito = { saldo: 5, desde: "2000-01-01T00:00:00Z" };

const PAGINAS = {
  claude: "https://platform.claude.com/settings/billing",
  openai: "https://platform.openai.com/settings/organization/billing/overview",
  supabase: "https://supabase.com/dashboard/org/_/usage",
};

function tamano(bytes: number) {
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(2)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}
const dolares = (n: number) => `US$ ${n.toFixed(2)}`;

function Barra({ titulo, usado, total, detalle, enlace }: { titulo: string; usado: number; total: number; detalle: string; enlace: string }) {
  const pct = total > 0 ? Math.min(100, (usado / total) * 100) : 100;
  const color = pct >= 90 ? "bg-coral" : pct >= 75 ? "bg-amber-500" : "bg-celeste";
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold">{titulo}</span>
        <span className="text-slate-500">{Math.round(pct)}%</span>
      </div>
      <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={titulo}>
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="text-xs text-slate-500">
        {detalle} ·{" "}
        <a href={enlace} target="_blank" rel="noreferrer" className="underline">ver en su página</a>
      </p>
    </div>
  );
}

async function gastadoDesde(supabase: SupabaseClient, proveedor: string, desde: string) {
  const { data, error } = await supabase.from("consumo_ia").select("costo_usd").eq("proveedor", proveedor).gte("created_at", desde);
  if (error) return null;
  return (data ?? []).reduce((s, f) => s + Number(f.costo_usd), 0);
}

export async function BarrasConsumo({ supabase }: { supabase: SupabaseClient }) {
  const [{ data: uso, error: errUso }, { data: ajustes }] = await Promise.all([
    supabase.rpc("uso_supabase"),
    supabase.from("ajustes").select("clave, valor").in("clave", ["credito_claude", "credito_openai"]),
  ]);
  if (errUso) {
    return (
      <p className="card text-sm text-amber-600">
        Para ver las barras de consumo falta correr una vez el archivo <b>009_consumo.sql</b> en Supabase.
      </p>
    );
  }
  const espacio = uso as { archivos: number; base: number };
  const credito = (p: string) => leerCredito(ajustes?.find((a) => a.clave === `credito_${p}`)?.valor) ?? CREDITO_INICIAL;
  const ia = await Promise.all(
    (["claude", "openai"] as const).map(async (p) => {
      const c = credito(p);
      return { p, c, gastado: (await gastadoDesde(supabase, p, c.desde)) ?? 0 };
    }),
  );
  const nombre = { claude: "Claude (arma los informes)", openai: "OpenAI (pasa los audios a texto)" };

  return (
    <div className="card space-y-5">
      <Barra
        titulo="Supabase: fotos y audios"
        usado={espacio.archivos}
        total={LIMITE_ARCHIVOS}
        detalle={`${tamano(espacio.archivos)} usados de 1 GB del plan gratis`}
        enlace={PAGINAS.supabase}
      />
      <Barra
        titulo="Supabase: base de datos"
        usado={espacio.base}
        total={LIMITE_BASE}
        detalle={`${tamano(espacio.base)} usados de 500 MB del plan gratis`}
        enlace={PAGINAS.supabase}
      />
      {ia.map(({ p, c, gastado }) => (
        <div key={p} className="space-y-2">
          <Barra
            titulo={nombre[p]}
            usado={gastado}
            total={c.saldo}
            detalle={`Gastado ${dolares(gastado)} de ${dolares(c.saldo)} · quedan unos ${dolares(Math.max(0, c.saldo - gastado))}`}
            enlace={PAGINAS[p]}
          />
          <details className="text-xs text-slate-500">
            <summary className="cursor-pointer">Cambiar el saldo (cuando recargues)</summary>
            <form action={guardarCredito} className="mt-2 flex flex-wrap items-end gap-2">
              <input type="hidden" name="proveedor" value={p} />
              <div>
                <label className="label">Saldo que figura hoy en su página (US$)</label>
                <input name="saldo" inputMode="decimal" required className="input w-32" placeholder="5" />
              </div>
              <button className="btn-secondary">Guardar</button>
            </form>
          </details>
        </div>
      ))}
      <p className="text-xs text-slate-500">
        El gasto de IA es una cuenta de la app según lo que usa cada informe; puede diferir unos centavos de la página oficial.
      </p>
    </div>
  );
}
