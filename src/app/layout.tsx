import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { RegistrarSW } from "@/components/RegistrarSW";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Informes de obra",
  description: "Informes y tareas de obra a partir de audios y fotos",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Informes", statusBarStyle: "default" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#ea580c" };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  let esAdmin = false;
  if (user) {
    const { data } = await supabase.from("profiles").select("rol").eq("id", user.id).single();
    esAdmin = data?.rol === "admin";
  }

  return (
    <html lang="es" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">
        <RegistrarSW />
        {user && (
          <header className="no-print sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
            <nav className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-3 text-sm">
              <Link href="/" className="flex items-center gap-2 font-bold text-slate-900">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-orange-600 text-white">IO</span>
                <span className="hidden sm:inline">Informes de obra</span>
              </Link>
              <div className="ml-auto flex items-center gap-4">
                <Link href="/captura" className="font-medium text-orange-600 hover:text-orange-700">📷 Carga rápida</Link>
                <Link href="/" className="text-slate-600 hover:text-slate-900">Obras</Link>
                <Link href="/seguridad" className="text-slate-600 hover:text-slate-900" title="Ingreso con huella, Face ID o PIN">🔒<span className="hidden sm:inline"> Ingreso</span></Link>
                {esAdmin && <Link href="/admin" className="text-slate-600 hover:text-slate-900">Administración</Link>}
                <form action="/logout" method="post">
                  <button className="text-slate-500 hover:text-slate-900">Salir</button>
                </form>
              </div>
            </nav>
          </header>
        )}
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
