import { AnchoCompleto } from "@/components/AnchoCompleto";

export default function DocumentosLayout({ children }: LayoutProps<"/documentos">) {
  return <AnchoCompleto>{children}</AnchoCompleto>;
}
