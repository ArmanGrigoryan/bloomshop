import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { Bloom } from "@/components/Bloom";
import { db } from "@/lib/db";
import { inSeason } from "@/lib/rules";
import { alternates, formatPrice, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/shop">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return {
    title: d.meta.shopTitle,
    description: d.meta.shopDesc,
    alternates: alternates(lang, "/shop"),
    openGraph: { title: d.meta.shopTitle, description: d.meta.shopDesc, url: `/${lang}/shop`, locale: lang },
  };
}

export default async function Shop({ params, searchParams }: PageProps<"/[lang]/shop">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  const cSlug = Array.isArray(sp.c) ? sp.c[0] : sp.c;
  const d = await getDictionary(lang);
  const month = new Date().getUTCMonth() + 1;
  const [categories, products] = await Promise.all([
    db.category.findMany({ orderBy: { sortOrder: "asc" } }),
    db.product.findMany({ where: { active: true, ...(cSlug ? { category: { slug: cSlug } } : {}) }, include: { variants: { orderBy: { sortOrder: "asc" } } }, orderBy: { slug: "asc" } }),
  ]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <h1 className="text-4xl font-bold">{d.shop.title}</h1>
      <nav aria-label={d.shop.title} className="mt-4 flex flex-wrap gap-2">
        <Link href={`/${lang}/shop`} aria-current={!cSlug ? "true" : undefined} className={`btn ${!cSlug ? "" : "btn-ghost"}`}>{d.shop.all}</Link>
        {categories.map((c) => (
          <Link key={c.id} href={`/${lang}/shop?c=${c.slug}`} aria-current={cSlug === c.slug ? "true" : undefined} className={`btn ${cSlug === c.slug ? "" : "btn-ghost"}`}>{pick(c, "name", lang)}</Link>
        ))}
      </nav>
      {products.length === 0 ? (
        <p className="mt-8 text-muted">{d.shop.empty}</p>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => {
            const inS = inSeason(month, p.seasonStart, p.seasonEnd);
            const total = p.variants.reduce((n, v) => n + v.stock, 0);
            const min = Math.min(...p.variants.map((v) => v.priceCents));
            const state = !inS
              ? d.shop.outOfSeason.replace("{from}", d.months[(p.seasonStart ?? 1) - 1]).replace("{to}", d.months[(p.seasonEnd ?? 12) - 1])
              : total === 0 ? d.shop.outOfStock : d.shop.inStock;
            return (
              <li key={p.id} className="card !p-3">
                <Link href={`/${lang}/shop/${p.slug}`} className="block">
                  <Bloom hue={p.hue} className={`h-auto w-full rounded ${!inS || total === 0 ? "opacity-60" : ""}`} />
                  <h2 className="mt-3 text-xl font-bold">{pick(p, "name", lang)}</h2>
                  <p className="text-muted">{d.shop.from} {formatPrice(min, lang)}</p>
                  <p className={`mt-1 text-sm font-semibold ${!inS || total === 0 ? "text-danger" : "text-ok"}`}>{state}</p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
