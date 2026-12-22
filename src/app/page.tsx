import { Home } from "@/home/Home";
import { product } from "./product";

const about = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: product.name,
  url: product.url,
  description: product.about,
  applicationCategory: "MultimediaApplication",
  operatingSystem: "Any",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};
export default function Page() {
  return (
    <>
      <script type="application/ld+json">{JSON.stringify(about)}</script>
      <Home />
    </>
  );
}
