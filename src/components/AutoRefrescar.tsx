"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Mientras haya informes procesándose, vuelve a cargar los datos de la página cada pocos segundos. */
export function AutoRefrescar({ activo, cada = 8000 }: { activo: boolean; cada?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!activo) return;
    const t = setInterval(() => router.refresh(), cada);
    return () => clearInterval(t);
  }, [activo, cada, router]);
  return null;
}
