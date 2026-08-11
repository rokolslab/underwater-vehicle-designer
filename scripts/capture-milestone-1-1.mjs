import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const outputDir = "docs/exec-plans/active/assets/workbench-milestone-1-1";
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch({ headless: true });

async function openPage(width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.addInitScript(() => localStorage.clear());
  await page.goto("http://127.0.0.1:5173/");
  return page;
}

async function selectWorkspace(page, name) {
  await page.getByRole("tab", { name }).click();
}

async function addEquipment(page, name, x, y, z) {
  await page.locator("#add-equipment").click();
  const inspector = page.locator("#equipment-inspector");
  await inspector.locator('[data-field="name"]').fill(name);
  await inspector.locator('[data-field="x"]').fill(String(x));
  await inspector.locator('[data-field="y"]').fill(String(y));
  await inspector.locator('[data-field="z"]').fill(String(z));
}

async function prepareEquipment(page, fit = true) {
  await selectWorkspace(page, "Equipment");
  await addEquipment(page, "Battery aft", -1.15, 0, 0);
  await addEquipment(page, "Payload", 0, 0.35, 0);
  await addEquipment(page, "Sonar forward", 0.6, -0.3, 0.15);
  await page.locator('#equipment-inspector [data-field="radius"]').fill("0.35");
  if (fit) await page.locator("#scene3d-fit-model").click();
  await page.waitForTimeout(150);
}

const initialHeader = await openPage(1280, 800);
await initialHeader.screenshot({ path: `${outputDir}/header-initial-1280x800.png` });
await initialHeader.close();

for (const viewport of [{ width: 1600, height: 900 }, { width: 1280, height: 800 }]) {
  const page = await openPage(viewport.width, viewport.height);
  await prepareEquipment(page);
  await page.screenshot({ path: `${outputDir}/equipment-${viewport.width}x${viewport.height}.png` });
  if (viewport.width === 1280) {
    await page.screenshot({ path: `${outputDir}/equipment-1280x800-full-page.png`, fullPage: true });
    await page.locator("#equipment-inspector [data-nudge-step]").selectOption("0.5");
    await page.locator('#equipment-inspector [data-action="nudge-equipment"][data-axis="x"][data-direction="1"]').click();
    await page.locator('#equipment-inspector [data-action="nudge-equipment"][data-axis="x"][data-direction="1"]').click();
    await page.waitForTimeout(100);
    await page.screenshot({ path: `${outputDir}/equipment-1280x800-after-move.png` });
  }
  await page.close();
}

for (const viewport of [{ width: 1600, height: 900 }, { width: 1280, height: 800 }]) {
  const page = await openPage(viewport.width, viewport.height);
  await selectWorkspace(page, "Geometry");
  await page.locator("#scene3d-fit-model").click();
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${outputDir}/geometry-${viewport.width}x${viewport.height}.png` });
  await page.close();
}

const compatibility = await openPage(1280, 800);
await selectWorkspace(compatibility, "Balance");
await compatibility.locator("#balance-workspace details > summary").click();
await compatibility.waitForTimeout(100);
await compatibility.screenshot({ path: `${outputDir}/balance-1280x800.png` });
await compatibility.close();

const mobile = await openPage(390, 844);
await prepareEquipment(mobile, false);
await mobile.evaluate(() => window.scrollTo(0, 0));
await mobile.screenshot({ path: `${outputDir}/header-engaged-mobile-390x844.png` });
await mobile.locator('#equipment-inspector [data-field="x"]').scrollIntoViewIfNeeded();
await mobile.waitForTimeout(100);
await mobile.screenshot({ path: `${outputDir}/mobile-390x844.png` });
await mobile.close();

await browser.close();
