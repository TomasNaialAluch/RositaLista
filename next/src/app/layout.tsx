import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Rosita Carnicería Premium - Lista de Precios",
  description: "Lista de precios de Rosita Carnicería Premium. Calculá cuánto vas a gastar y hacé tu pedido por WhatsApp.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
