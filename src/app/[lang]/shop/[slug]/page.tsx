import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { AddToCart } from "./AddToCart";
import { Bloom } from "@/components/Bloom";
import { db } from "@/lib/db";
import { inSeason } from "@/lib/rules";
import { alternates, formatPrice, pick, siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/shop/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) return {};
  const p = await db.product.findUnique({ where: { slug } });
  if (!p) return {};
  const title = pick(p, "name", lang);
  const description = pick(p, "desc", lang);
  return { title, description, alternates: alternates(lang, `/shop/${slug}`), openGraph: { title, description, url: `/${lang}/shop/${slug}`, locale: lang } };
}

export default async function ProductPage({ params }: PageProps<"/[lang]/shop/[slug]">) {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const p = await db.product.findUnique({ where: { slug }, include: { variants: { orderBy: { sortOrder: "asc" } } } });
  if (!p || !p.active) notFound();
  const month = new Date().getUTCMonth() + 1;
  const inS = inSeason(month, p.seasonStart, p.seasonEnd);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: pick(p, "name", lang),
    description: pick(p, "desc", lang),
    sku: p.variants[0]?.sku,
    offers: p.variants.map((v) => ({
      "@type": "Offer",
      sku: v.sku,
      price: (v.priceCents / 100).toFixed(2),
      priceCurrency: "EUR",
      availability: inS && v.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url: `${siteUrl}/${lang}/shop/${p.slug}`,
    })),
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Link href={`/${lang}/shop`} className="underline">← {d.shop.back}</Link>
      <div className="mt-4 grid gap-8 md:grid-cols-2">
        <Bloom hue={p.hue} className={`h-auto w-full rounded ${!inS ? "opacity-60" : ""}`} />
        <div>
          <h1 className="text-4xl font-bold">{pick(p, "name", lang)}</h1>
          <p className="mt-2 text-muted">{pick(p, "desc", lang)}</p>
          {p.seasonStart != null && p.seasonEnd != null && (
            <p className="mt-2 text-sm font-semibold">{d.shop.season.replace("{from}", d.months[p.seasonStart - 1]).replace("{to}", d.months[p.seasonEnd - 1])}</p>
          )}
          {!inS ? (
            <p className="err mt-4 text-base" role="status">{d.shop.unavailable}</p>
          ) : (
            <AddToCart
              lang={lang}
              labels={{ variant: d.shop.variant, quantity: d.shop.quantity, add: d.shop.addToCart, added: d.shop.added, viewCart: d.shop.viewCart, soldOut: d.shop.outOfStock, low: d.shop.lowStock }}
              variants={p.variants.map((v) => ({ id: v.id, name: pick(v, "name", lang), price: formatPrice(v.priceCents, lang), stock: v.stock, lowAt: v.lowStockAt }))}
            />
          )}
        </div>
      </div>
    </div>
  );
}
