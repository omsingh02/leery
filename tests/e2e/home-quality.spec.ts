/// <reference lib="dom" />

import { expect, test, type Page } from "@playwright/test";

async function seedHome(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("leery.name", "hdmi");
    localStorage.setItem(
      "leery.room",
      JSON.stringify({ code: "JWZD9M", at: Date.now() }),
    );
  });
}

async function readLayout(page: Page) {
  return page.evaluate(() => {
    const required = <T extends Element>(selector: string): T => {
      const element = document.querySelector<T>(selector);
      if (!element) throw new Error(`Missing ${selector}`);
      return element;
    };
    const overlaps = (a: DOMRect, b: DOMRect) =>
      a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

    const solo = required<HTMLButtonElement>('[data-testid="solo-start"]');
    const botIcon = required<SVGElement>('[data-testid="solo-start"] svg');
    const dismiss = required<HTMLButtonElement>('[aria-label="Dismiss saved room"]');
    const rejoin = required<HTMLButtonElement>('[data-testid="rejoin-room"]');
    const roomCode = required<HTMLElement>('[data-testid="rejoin-card"] .font-display');
    const highlights = required<HTMLUListElement>('[aria-label="Highlights"]');
    const main = required<HTMLElement>("main");
    const cardFan = required<HTMLElement>(".home-card-fan");
    const pills = Array.from(highlights.children) as HTMLElement[];

    const iconRect = botIcon.getBoundingClientRect();
    const dismissRect = dismiss.getBoundingClientRect();
    const rejoinRect = rejoin.getBoundingClientRect();
    const codeRect = roomCode.getBoundingClientRect();

    return {
      icon: {
        width: iconRect.width,
        height: iconRect.height,
        flexShrink: getComputedStyle(botIcon).flexShrink,
      },
      dismiss: {
        width: dismissRect.width,
        height: dismissRect.height,
        label: dismiss.getAttribute("aria-label"),
      },
      codeOverlapsRejoin: overlaps(codeRect, rejoinRect),
      pillRows: new Set(pills.map((pill) => Math.round(pill.getBoundingClientRect().top))).size,
      pillWhiteSpace: pills.map((pill) => getComputedStyle(pill).whiteSpace),
      bottomPadding: Number.parseFloat(getComputedStyle(main).paddingBottom),
      cardFanTransform: getComputedStyle(cardFan).transform,
      soloHeight: solo.getBoundingClientRect().height,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
}

for (const fixture of [
  { name: "standalone-sized", width: 360, height: 820, compact: false },
  { name: "short browser", width: 360, height: 520, compact: true },
  { name: "narrow phone", width: 320, height: 568, compact: true },
]) {
  test(`home remains usable on a ${fixture.name} viewport`, async ({ page }) => {
    await page.setViewportSize({ width: fixture.width, height: fixture.height });
    await seedHome(page);
    await page.goto("/");
    await expect(page.getByTestId("rejoin-card")).toBeVisible();

    const layout = await readLayout(page);
    expect(layout.icon.width).toBeGreaterThanOrEqual(18);
    expect(layout.icon.height).toBeGreaterThanOrEqual(18);
    expect(layout.icon.flexShrink).toBe("0");
    expect(layout.dismiss.width).toBeGreaterThanOrEqual(44);
    expect(layout.dismiss.height).toBeGreaterThanOrEqual(44);
    expect(layout.dismiss.label).toBe("Dismiss saved room");
    expect(layout.codeOverlapsRejoin).toBe(false);
    expect(layout.pillWhiteSpace).toEqual(["nowrap", "nowrap", "nowrap"]);
    expect(layout.bottomPadding).toBeGreaterThanOrEqual(16);
    expect(layout.soloHeight).toBeGreaterThanOrEqual(44);
    expect(layout.horizontalOverflow).toBe(false);

    if (fixture.compact) expect(layout.cardFanTransform).not.toBe("none");
    else expect(layout.cardFanTransform).toBe("none");

    if (fixture.width === 320) expect(layout.pillRows).toBeGreaterThan(1);
  });
}

test("home controls survive 200% text scaling without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 820 });
  await seedHome(page);
  await page.goto("/");
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });

  await expect(page.getByTestId("rejoin-card")).toBeVisible();
  await expect(page.getByTestId("solo-start")).toContainText("Play vs bots");
  await expect(page.getByRole("button", { name: "Dismiss saved room" })).toBeVisible();

  const result = await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("button"));
    return {
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
      clippedButtons: buttons
        .filter((button) => {
          const rect = button.getBoundingClientRect();
          return rect.left < 0 || rect.right > window.innerWidth;
        })
        .map((button) => button.getAttribute("aria-label") || button.textContent?.trim()),
    };
  });

  expect(result.horizontalOverflow).toBe(false);
  expect(result.clippedButtons).toEqual([]);
});

test("manifest has a stable standalone identity and complete install icons", async ({ request }) => {
  const response = await request.get("/manifest.webmanifest");
  expect(response.ok()).toBe(true);

  const manifest = await response.json();
  expect(manifest).toMatchObject({
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
  });
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ sizes: "192x192", purpose: "any" }),
      expect.objectContaining({ sizes: "512x512", purpose: "any" }),
      expect.objectContaining({ sizes: "512x512", purpose: "maskable" }),
    ]),
  );
});
