import type { Metadata, Viewport } from "next";
import { Roboto } from "next/font/google";
import localFont from "next/font/local";
import Link from "next/link";
import { puedeBackPresupuestos, sesionActual } from "@/lib/auth";
import { RegistrarSW } from "@/components/RegistrarSW";
import { InstalarApp } from "@/components/InstalarApp";
import { MenuMovil } from "@/components/MenuMovil";
import { MenuAjustes } from "@/components/MenuAjustes";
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

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { user, perfil } = await sesionActual();
  const esAdmin = perfil?.rol === "admin";
  const backPresupuestos = puedeBackPresupuestos(perfil);
  const link = "text-slate-600 hover:text-slate-900";

  return (
    <html lang="es" className={`${roboto.variable} ${kargen.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col overflow-x-clip font-sans">
        <RegistrarSW />
        {user && (
          <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-panel/90 backdrop-blur">
            <nav className="mx-auto flex h-14 max-w-5xl items-center gap-4 px-4 text-sm">
              <Link href="/" className="flex items-center" aria-label="Licen - inicio">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo-licen.svg" alt="Licen" className="h-7 w-auto" />
              </Link>
              <div className="ml-auto flex items-center gap-4">
                <div className="hidden items-center gap-5 sm:flex">
                  <Link href="/captura" className="font-medium text-orange-600 hover:text-orange-700">📷 Carga rápida</Link>
                  <Link href="/" className={link}>Inicio</Link>
                  <Link href="/obras" className={link}>Obras</Link>
                  <Link href="/presupuestos" className={link}>Presupuestos</Link>
                  <MenuAjustes esAdmin={esAdmin} backPresupuestos={backPresupuestos} />
                </div>
                <InstalarApp />
                <MenuMovil esAdmin={esAdmin} backPresupuestos={backPresupuestos} />
              </div>
            </nav>
          </header>
        )}
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
