import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "./dictionaries";
import { Bloom } from "@/components/Bloom";
import { db } from "@/lib/db";
import { alternates, formatPrice, pick, siteUrl } from "@/lib/site";
import { inSeason } from "@/lib/rules";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return {
    title: d.meta.homeTitle,
    description: d.meta.homeDesc,
    alternates: alternates(lang),
    openGraph: { title: d.meta.homeTitle, description: d.meta.homeDesc, url: `/${lang}`, locale: lang },
    twitter: { title: d.meta.homeTitle, description: d.meta.homeDesc },
  };
}

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const month = new Date().getUTCMonth() + 1;
  const [categories, products] = await Promise.all([
    db.category.findMany({ orderBy: { sortOrder: "asc" } }),
    db.product.findMany({ where: { active: true }, include: { variants: true }, orderBy: { slug: "asc" } }),
  ]);
  const featured = products.filter((p) => inSeason(month, p.seasonStart, p.seasonEnd)).slice(0, 4);

  // Structured data only states what the demo contains. No address, rating or phone is invented.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Florist",
    name: "BloomShop Demo Florist",
    description: d.meta.homeDesc,
    url: `${siteUrl}/${lang}`,
    inLanguage: lang,
    openingHoursSpecification: [{ "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], opens: "09:00", closes: "18:00" }],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <section className="bg-charcoal text-[#fff7ef]">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:py-24">
          <div>
            <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-[#ffb08a]">{d.home.eyebrow}</p>
            <h1 className="text-4xl font-bold leading-tight md:text-6xl">{d.home.title}</h1>
            <p className="mt-5 max-w-lg text-lg text-[#ead9c8]">{d.home.lead}</p>
            <Link href={`/${lang}/shop`} className="btn mt-8 !bg-[#ffb08a] !border-[#ffb08a] !text-[#3b2418]">{d.home.cta}</Link>
          </div>
          <div aria-hidden="true" className="mx-auto grid w-full max-w-sm grid-cols-2 gap-3">
            {[350, 45, 320, 140].map((h) => <Bloom key={h} hue={h} className="h-auto w-full rounded" />)}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12" aria-label={d.home.categories}>
        <h2 className="text-2xl font-bold">{d.home.categories}</h2>
        <ul className="mt-4 flex flex-wrap gap-3">
          {categories.map((c) => (
            <li key={c.id}><Link href={`/${lang}/shop?c=${c.slug}`} className="btn btn-ghost">{pick(c, "name", lang)}</Link></li>
          ))}
        </ul>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {featured.map((p) => (
            <li key={p.id} className="card !p-3">
              <Link href={`/${lang}/shop/${p.slug}`} className="block">
                <Bloom hue={p.hue} className="h-auto w-full rounded" />
                <h3 className="mt-3 text-lg font-bold">{pick(p, "name", lang)}</h3>
                <p className="text-muted">{d.shop.from} {formatPrice(Math.min(...p.variants.map((v) => v.priceCents)), lang)}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-4 md:grid-cols-3">
        <div className="card"><h2 className="text-xl font-bold">{d.home.hoursTitle}</h2><p className="mt-2">{d.home.hours}</p></div>
        <div className="card"><h2 className="text-xl font-bold">{d.home.deliveryTitle}</h2><p className="mt-2 text-muted">{d.home.delivery}</p></div>
        <div className="card"><h2 className="text-xl font-bold">{d.home.locationTitle}</h2><p className="mt-2 text-muted">{d.home.location}</p></div>
      </section>
    </>
  );
}
