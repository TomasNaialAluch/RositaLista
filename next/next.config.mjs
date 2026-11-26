/** Sitio estático: no hay backend (los precios salen de JSON y el pedido va por WhatsApp). */
const nextConfig = {
  output: "export",
  images: { unoptimized: true },
};
export default nextConfig;
