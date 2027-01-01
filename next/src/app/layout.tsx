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
import "@/styles/components/chat/fab.css";
import "@/styles/temas/temas.css";
import "@/styles/temas/chat-rosa.css";
import "@/styles/temas/desktop.css";
import "@/styles/temas/movil.css";

export const metadata: Metadata = {
  title: "Rosita Carnicería Premium - Lista de Precios",
  description: "Lista de precios de Rosita Carnicería Premium. Calculá cuánto vas a gastar y hacé tu pedido por WhatsApp.",
  icons: { icon: "/logo.png" },
};
// Con el teclado abierto la página se achica (Android), así el campo de escribir queda a la vista.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Los atributos son los del diseño oficial (ver lib/estilo.ts): así no parpadea al cargar.
    <html lang="es" data-estilo="a" data-tarjeta="caja" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600;700&family=Anton&family=Caveat:wght@700&family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600;1,700&family=DM+Sans:wght@400;500;700;800&family=Figtree:wght@400;500;600;700;800&family=Montserrat:wght@700&family=Nunito:wght@400;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Young+Serif&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
