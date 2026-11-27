import "dotenv/config";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL }) });

const categories = [
  { slug: "bouquets", sortOrder: 1, nameEn: "Bouquets", nameNl: "Boeketten", nameFr: "Bouquets" },
  { slug: "plants", sortOrder: 2, nameEn: "Plants", nameNl: "Planten", nameFr: "Plantes" },
  { slug: "seasonal", sortOrder: 3, nameEn: "Seasonal", nameNl: "Seizoen", nameFr: "De saison" },
];

type P = { slug: string; cat: string; hue: number; seasonStart?: number; seasonEnd?: number; nameEn: string; nameNl: string; nameFr: string; descEn: string; descNl: string; descFr: string; variants: [string, string, string, string, number, number][] };
// variants: [sku, nameEn, nameNl, nameFr, priceCents, stock]
const products: P[] = [
  { slug: "rose-romance", cat: "bouquets", hue: 350, nameEn: "Rose romance", nameNl: "Rozenromance", nameFr: "Romance de roses",
    descEn: "Fresh roses with eucalyptus, hand-tied (demo product).", descNl: "Verse rozen met eucalyptus, met de hand gebonden (demoproduct).", descFr: "Roses fraîches et eucalyptus, liées à la main (produit de démo).",
    variants: [["ROSE-S", "Small (12 stems)", "Klein (12 stelen)", "Petit (12 tiges)", 3500, 12], ["ROSE-M", "Medium (24 stems)", "Middel (24 stelen)", "Moyen (24 tiges)", 5500, 8], ["ROSE-L", "Large (40 stems)", "Groot (40 stelen)", "Grand (40 tiges)", 8500, 4]] },
  { slug: "sunny-meadow", cat: "bouquets", hue: 45, nameEn: "Sunny meadow", nameNl: "Zonnige weide", nameFr: "Prairie ensoleillée",
    descEn: "A loose mix of sunflowers and field flowers (demo product).", descNl: "Een losse mix van zonnebloemen en veldbloemen (demoproduct).", descFr: "Un mélange léger de tournesols et de fleurs des champs (produit de démo).",
    variants: [["MEAD-M", "Medium", "Middel", "Moyen", 3900, 10], ["MEAD-L", "Large", "Groot", "Grand", 5900, 5]] },
  { slug: "pastel-peonies", cat: "bouquets", hue: 320, nameEn: "Pastel peonies", nameNl: "Pastelpioenen", nameFr: "Pivoines pastel",
    descEn: "Soft pink peonies with greenery (demo product).", descNl: "Zachtroze pioenen met groen (demoproduct).", descFr: "Pivoines rose tendre avec feuillage (produit de démo).",
    variants: [["PEON-M", "Medium", "Middel", "Moyen", 6500, 6]] },
  { slug: "orchid-white", cat: "plants", hue: 290, nameEn: "White orchid", nameNl: "Witte orchidee", nameFr: "Orchidée blanche",
    descEn: "Phalaenopsis orchid in a ceramic pot (demo product).", descNl: "Phalaenopsis-orchidee in een keramische pot (demoproduct).", descFr: "Orchidée phalaenopsis en pot céramique (produit de démo).",
    variants: [["ORCH-1", "One stem", "Eén tak", "Une tige", 2900, 15], ["ORCH-2", "Two stems", "Twee takken", "Deux tiges", 4500, 6]] },
  { slug: "succulent-trio", cat: "plants", hue: 140, nameEn: "Succulent trio", nameNl: "Vetplanttrio", nameFr: "Trio de succulentes",
    descEn: "Three easy-care succulents in a wooden tray (demo product).", descNl: "Drie onderhoudsvriendelijke vetplanten in een houten schaal (demoproduct).", descFr: "Trois succulentes faciles d'entretien dans un plateau en bois (produit de démo).",
    variants: [["SUCC-3", "Trio", "Trio", "Trio", 2500, 20]] },
  { slug: "winter-amaryllis", cat: "seasonal", hue: 5, seasonStart: 11, seasonEnd: 2, nameEn: "Winter amaryllis", nameNl: "Winteramaryllis", nameFr: "Amaryllis d'hiver",
    descEn: "Bold red amaryllis, available November to February (demo product).", descNl: "Opvallende rode amaryllis, beschikbaar van november tot februari (demoproduct).", descFr: "Amaryllis rouge éclatant, disponible de novembre à février (produit de démo).",
    variants: [["AMAR-1", "Single bulb in pot", "Eén bol in pot", "Un bulbe en pot", 1900, 9]] },
  { slug: "spring-tulips", cat: "seasonal", hue: 20, seasonStart: 3, seasonEnd: 5, nameEn: "Spring tulips", nameNl: "Lentetulpen", nameFr: "Tulipes de printemps",
    descEn: "Tulip bunch, available March to May (demo product, currently out of season).", descNl: "Bos tulpen, beschikbaar van maart tot mei (demoproduct, momenteel buiten het seizoen).", descFr: "Bouquet de tulipes, disponible de mars à mai (produit de démo, actuellement hors saison).",
    variants: [["TULP-20", "20 stems", "20 stelen", "20 tiges", 2400, 30]] },
];

async function main() {
  await db.activityLog.deleteMany();
  await db.orderItem.deleteMany();
  await db.order.deleteMany();
  await db.variant.deleteMany();
  await db.product.deleteMany();
  await db.category.deleteMany();
  await db.deliveryZone.deleteMany();
  await db.setting.deleteMany();
  await db.user.deleteMany();

  const hash = await bcrypt.hash("demo1234", 10);
  await db.user.create({ data: { email: "owner@bloomshop.demo", name: "Demo Owner", passwordHash: hash, role: "OWNER" } });
  await db.user.create({ data: { email: "staff@bloomshop.demo", name: "Demo Florist", passwordHash: hash, role: "STAFF" } });
  await db.setting.create({ data: { id: 1, windows: "09-12,12-15,15-18", closedWeekdays: "0", minLeadDays: 1, maxPerWindow: 8 } });
  await db.deliveryZone.create({ data: { name: "City centre", postcodes: "9000,9030,9040", feeCents: 495, freeOverCents: 6000 } });
  await db.deliveryZone.create({ data: { name: "Outer area", postcodes: "9100,9200,9300", feeCents: 995 } });

  const cat: Record<string, string> = {};
  for (const c of categories) cat[c.slug] = (await db.category.create({ data: c })).id;
  const variants: Awaited<ReturnType<typeof db.variant.create>>[] = [];
  const productRows: Awaited<ReturnType<typeof db.product.create>>[] = [];
  for (const p of products) {
    const { variants: vs, cat: c, ...rest } = p;
    const row = await db.product.create({ data: { ...rest, categoryId: cat[c] } });
    productRows.push(row);
    for (const [i, v] of vs.entries()) variants.push(await db.variant.create({ data: { productId: row.id, sku: v[0], nameEn: v[1], nameNl: v[2], nameFr: v[3], priceCents: v[4], stock: v[5], sortOrder: i, lowStockAt: 3 } }));
  }
  // One variant is already low on stock so the low-stock alert is visible in the demo.
  await db.variant.update({ where: { sku: "ROSE-L" }, data: { stock: 2 } });

  // Demo history: delivered orders over the last 3 weeks (stock was already reduced by the seed values above).
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const names = ["Anna Peeters", "Luc Maes", "Sara Jacobs", "Tom Wouters", "Ines Claes"];
  const windows = ["09-12", "12-15", "15-18"];
  let n = 0;
  for (let back = 1; back <= 21; back++) {
    const day = new Date(today.getTime() - back * 86_400_000);
    if (day.getUTCDay() === 0) continue;
    const v = variants[(n * 3) % variants.length];
    const qty = 1 + (n % 2);
    const pickup = n % 3 === 0;
    const fee = pickup ? 0 : 495;
    const sub = v.priceCents * qty;
    const prod = productRows.find((p) => p.id === v.productId)!;
    await db.order.create({ data: {
      token: randomBytes(18).toString("base64url"), status: n % 8 === 0 ? "CANCELLED" : "DELIVERED", fulfillment: pickup ? "PICKUP" : "DELIVERY",
      customerName: names[n % names.length], customerEmail: `demo.buyer${(n % names.length) + 1}@example.com`, recipientName: names[(n + 1) % names.length],
      addressLine: pickup ? null : `${10 + n} Demo Street`, postcode: pickup ? null : "9000", city: pickup ? null : "Demo City", date: day, window: windows[n % 3],
      giftMessage: n % 2 === 0 ? "Thinking of you!" : null, subtotalCents: sub, deliveryCents: fee, totalCents: sub + fee,
      items: { create: [{ variantId: v.id, productName: prod.nameEn, variantName: v.nameEn, unitPriceCents: v.priceCents, quantity: qty }] },
    } });
    n++;
  }
  console.log(`Seeded: ${categories.length} categories, ${products.length} products, ${variants.length} variants, 2 delivery zones, ${n} past orders. Logins: owner@bloomshop.demo / staff@bloomshop.demo, password demo1234`);
}

main().finally(() => db.$disconnect());
