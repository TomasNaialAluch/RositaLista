import type { Metadata, Viewport } from "next";

// CSS global + un archivo por componente (mismo mapeo que en la versión estática).
import "@/styles/styles.css";
import "@/styles/components/chrome/header.css";
import "@/styles/components/chrome/intro.css";
import "@/styles/components/chrome/viewToggle.css";
import "@/styles/components/chrome/collapseToggle.css";
import "@/styles/components/chrome/footer.css";
import "@/styles/components/cart/cart.css";
import "@/styles/components/catalog/cards.css";
import "@/styles/components/catalog/productList.css";
import "@/styles/components/catalog/searchBar.css";
import "@/styles/components/catalog/calcularAsado.css";
import "@/styles/components/catalog/asadoFilter.css";
import "@/styles/components/nav/nav.css";
import "@/styles/components/nav/orbe.css";
import "@/styles/components/chat/chat.css";
import "@/styles/components/account/account.css";
import "@/styles/temas/temas.css";

export const metadata: Metadata = {
  title: "Rosita Carnicería Premium - Lista de Precios",
  description: "Lista de precios de Rosita Carnicería Premium. Calculá cuánto vas a gastar y hacé tu pedido por WhatsApp.",
  icons: { icon: "/logo.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600;700&family=Archivo:wght@400;500;600;700;800&family=Bitter:wght@600;700;800&family=Fraunces:ital,opsz,wght@0,9..144,600;0,9..144,700;1,9..144,600&family=Karla:wght@400;500;600;700;800&family=Source+Sans+3:wght@400;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
