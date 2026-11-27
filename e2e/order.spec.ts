import { expect, test } from "@playwright/test";

// Demo workflow: order a bouquet with a gift message for a scheduled delivery, see it in the admin queue and
// on the preparation sheet, move it through the status workflow, and cancel it (which restores the stock).
function randomOpenDay() {
  for (;;) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + 40 + Math.floor(Math.random() * 250));
    if (d.getUTCDay() !== 0) return d.toISOString().slice(0, 10); // closed on Sundays
  }
}
const stamp = Date.now();
const email = `e2e-${stamp}@example.com`;
const date = randomOpenDay();
const gift = `Happy birthday ${stamp}!`;

test("order a bouquet with gift message and delivery date, process it in admin", async ({ page, browser }) => {
  // Shop -> product -> cart
  await page.goto("/en/shop");
  await page.getByRole("link", { name: /Pastel peonies/ }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText("Added to cart")).toBeVisible();
  await expect(page.getByTestId("cart-count")).toHaveText("1");
  await page.goto("/en/cart");
  await expect(page.getByTestId("cart-subtotal")).toHaveText("€65.00");
  await page.getByRole("link", { name: "Go to checkout" }).click();

  // Checkout: delivery to a city-zone postcode. 6500 is above the free-delivery threshold.
  await page.getByLabel("Recipient name").fill("E2E Recipient");
  await page.getByLabel("Street and number").fill("1 Flower Street");
  await page.getByLabel("Postcode").fill("9000");
  await page.getByLabel("City").fill("Demo City");
  await expect(page.getByText("Delivery zone: City centre")).toBeVisible();
  await expect(page.getByTestId("delivery-fee")).toHaveText("Free");
  await expect(page.getByTestId("order-total")).toHaveText("€65.00");
  await page.getByLabel("Date").fill(date);
  await page.getByRole("button", { name: "09:00 – 12:00" }).click();
  await page.getByLabel(/Gift message/).fill(gift);
  await page.getByLabel("Your name").fill("E2E Buyer");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Place order" }).click();

  await expect(page.getByRole("heading", { name: "Order received" })).toBeVisible();
  await expect(page.getByTestId("status")).toHaveText("Placed");
  await expect(page.getByText(gift)).toBeVisible();
  await expect(page.getByTestId("cart-count")).toHaveText("0"); // cart emptied after ordering
  const orderUrl = page.url();

  // Staff sees it in the queue and on the preparation sheet.
  const ctx = await browser.newContext();
  const admin = await ctx.newPage();
  await admin.goto("/en/login");
  await admin.getByLabel("Email").fill("staff@bloomshop.demo");
  await admin.getByLabel("Password").fill("demo1234");
  await admin.getByRole("button", { name: "Sign in" }).click();
  await expect(admin.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(admin.getByTestId("low-stock")).toContainText("Rose romance"); // seeded low-stock alert
  await admin.goto(`/en/admin/orders?q=${encodeURIComponent(email)}`);
  await expect(admin.getByText(`E2E Buyer`)).toBeVisible();
  await admin.goto(`/en/admin/prep?date=${date}`);
  await expect(admin.getByText(gift)).toBeVisible();
  await expect(admin.getByText("E2E Recipient")).toBeVisible();

  // Status workflow: only the next step is offered; the customer page follows.
  await admin.goto(`/en/admin/orders?q=${encodeURIComponent(email)}`);
  await expect(admin.getByRole("button", { name: "Move to: Preparing" })).toHaveCount(0);
  await admin.getByRole("button", { name: "Move to: Accepted" }).click();
  await expect(admin.getByTestId("row-status")).toHaveText("Accepted");
  await page.goto(orderUrl);
  await expect(page.getByTestId("status")).toHaveText("Accepted");

  // Cancelling is still allowed before preparation and restores the stock.
  await admin.getByRole("button", { name: "Cancel" }).click();
  await expect(admin.getByTestId("row-status")).toHaveText("Cancelled");
  await ctx.close();
});

test("out-of-season products cannot be ordered", async ({ page }) => {
  const month = new Date().getUTCMonth() + 1;
  test.skip(month >= 3 && month <= 5, "tulips are in season");
  await page.goto("/en/shop/spring-tulips");
  await expect(page.getByText("Not available right now")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add to cart" })).toHaveCount(0);
});

test("staff cannot open owner pages; signed-out visitors go to login", async ({ page, browser }) => {
  await page.goto("/en/admin/orders");
  await expect(page).toHaveURL(/\/en\/login/);
  const ctx = await browser.newContext();
  const staff = await ctx.newPage();
  await staff.goto("/en/login");
  await staff.getByLabel("Email").fill("staff@bloomshop.demo");
  await staff.getByLabel("Password").fill("demo1234");
  await staff.getByRole("button", { name: "Sign in" }).click();
  await expect(staff.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await staff.goto("/en/admin/products");
  await expect(staff).toHaveURL(/forbidden=1/);
  await ctx.close();
  const robots = await page.request.get("/robots.txt");
  expect(await robots.text()).toContain("Disallow: /*/admin");
});

test("pages exist in all three languages", async ({ page }) => {
  for (const [lang, h1] of [["en", "Fresh flowers, on time."], ["nl", "Verse bloemen, op tijd."], ["fr", "Des fleurs fraîches, à l'heure."]]) {
    await page.goto(`/${lang}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
  }
});
