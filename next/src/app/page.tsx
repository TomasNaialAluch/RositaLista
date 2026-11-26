import config from "@/data/config.json";
import productsData from "@/data/products.json";
import type { Config, Products } from "@/lib/types";
import { Shell } from "@/components/Shell";

export default function Home() {
  return <Shell config={config as unknown as Config} products={productsData.categories as unknown as Products} />;
}
