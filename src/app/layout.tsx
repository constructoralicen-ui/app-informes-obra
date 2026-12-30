import type { Metadata, Viewport } from "next";
import { Roboto } from "next/font/google";
import localFont from "next/font/local";
import { Suspense } from "react";
import Link from "next/link";
import { puedeBackPresupuestos, sesionActual } from "@/lib/auth";
import { puedeVer, puedeVerObras } from "@/lib/permisos";
import { VolverAlInicio } from "@/components/VolverAlInicio";
import { AL_ABRIR } from "@/lib/entrada";
import { RegistrarSW } from "@/components/RegistrarSW";
import { InstalarApp } from "@/components/InstalarApp";
import { MenuMovil } from "@/components/MenuMovil";
import { MenuUsuario } from "@/components/MenuUsuario";
import "./globals.css";

const roboto = Roboto({ variable: "--font-roboto", subsets: ["latin"], weight: ["300", "400", "500", "700"] });
const kargen = localFont({ variable: "--font-kargen", src: "./fonts/Kargen-Bold.woff2", weight: "700", display: "swap" });

export const metadata: Metadata = {
  title: "Licen",
  description: "Informes de visita y partes semanales de obra a partir de fotos y audios",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Licen", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#111318", colorScheme: "dark" };

async function Encabezado() {
  const { user, perfil } = await sesionActual();
  if (!user) return null;
  const esAdmin = perfil?.rol === "admin";
  const obras = puedeVerObras(perfil);
  const presupuestos = puedeVer(perfil, "presupuestos");
  const configuracion = puedeBackPresupuestos(perfil);
  const nombre = perfil?.nombre ?? perfil?.email ?? "Mi usuario";
  const link = "text-slate-600 hover:text-slate-900";

  return (
    <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-panel/90 backdrop-blur">
      <nav className="flex h-14 items-center gap-4 px-4 text-sm sm:px-6">
        <Link href="/" className="flex items-center" aria-label="Licen - inicio">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-licen.svg" alt="Licen" className="h-7 w-auto" />
        </Link>
        <div className="ml-auto flex items-center gap-4">
          <div className="hidden items-center gap-5 lg:flex">
            <Link href="/" className={link}>Inicio</Link>
            {obras && <Link href="/obras" className={link}>Obras</Link>}
            {presupuestos && <Link href="/presupuestos" className={link}>Presupuestos</Link>}
            {presupuestos && <Link href="/comparativas" className={link}>Comparativas</Link>}
            {esAdmin && <Link href="/honorarios" className={link}>Honorarios</Link>}
            {esAdmin && <Link href="/documentos" className={link}>Documentos</Link>}
            {configuracion && <Link href="/configuracion" className={link}>Configuración</Link>}
            <MenuUsuario nombre={nombre} />
          </div>
          <InstalarApp />
          <MenuMovil esAdmin={esAdmin} obras={obras} presupuestos={presupuestos} configuracion={configuracion} nombre={nombre} />
        </div>
      </nav>
    </header>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${roboto.variable} ${kargen.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col overflow-x-clip font-sans">
        <script dangerouslySetInnerHTML={{ __html: AL_ABRIR }} />
        <VolverAlInicio />
        <RegistrarSW />
        {/* La página no espera al encabezado: se muestra enseguida y el menú aparece cuando llega el perfil */}
        <Suspense fallback={<div className="no-print h-14 border-b border-slate-200 bg-panel/90" />}>
          <Encabezado />
        </Suspense>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
