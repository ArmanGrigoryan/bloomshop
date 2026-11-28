import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { saveVariant, setProductActive } from "../actions";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function ProductsAdmin({ params }: PageProps<"/[lang]/admin/products">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER"]);
  const d = await getDictionary(lang);
  const t = d.admin.products;
  const products = await db.product.findMany({ include: { variants: { orderBy: { sortOrder: "asc" } } }, orderBy: { slug: "asc" } });
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      {products.map((p) => (
        <article key={p.id} className="card mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">{pick(p, "name", lang)}{p.seasonStart != null && p.seasonEnd != null && <span className="ml-2 text-sm font-normal text-muted">{t.season}: {d.months[p.seasonStart - 1]}–{d.months[p.seasonEnd - 1]}</span>}</h2>
            <form action={setProductActive.bind(null, lang, p.id, !p.active)}>
              <button className={`btn ${p.active ? "btn-ghost" : ""} !min-h-[36px] !px-3`}>{p.active ? `${t.active}: ✓` : `${t.active}: ✗`}</button>
            </form>
          </div>
          <ul className="mt-3 grid gap-3">
            {p.variants.map((v) => (
              <li key={v.id}>
                <form action={saveVariant.bind(null, lang)} className="grid items-end gap-3 sm:grid-cols-[1fr_110px_100px_100px_auto]">
                  <input type="hidden" name="id" value={v.id} />
                  <div><p className="label">{t.variant}</p><p className="py-2">{pick(v, "name", lang)} <span className="font-mono text-sm text-muted">{v.sku}</span></p></div>
                  <div><label className="label" htmlFor={`pr-${v.id}`}>{t.price}</label><input id={`pr-${v.id}`} name="price" type="number" min={0} step="0.01" defaultValue={(v.priceCents / 100).toFixed(2)} className="field" /></div>
                  <div><label className="label" htmlFor={`st-${v.id}`}>{t.stock}</label><input id={`st-${v.id}`} name="stock" type="number" min={0} defaultValue={v.stock} className="field" /></div>
                  <div><label className="label" htmlFor={`lo-${v.id}`}>{t.lowAt}</label><input id={`lo-${v.id}`} name="lowAt" type="number" min={0} defaultValue={v.lowStockAt} className="field" /></div>
                  <button className="btn">{t.save}</button>
                </form>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}
