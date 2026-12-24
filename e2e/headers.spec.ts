import { expect, test } from "@playwright/test";

test("pages come with the security headers, and the policy blocks nothing the home page loads", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (m) => {
    if (m.text().includes("Content Security Policy")) blocked.push(m.text());
  });
  for (const path of ["/", "/decks"]) {
    const headers = (await page.goto(path))!.headers();
    expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    await expect(page.locator("#root > *").first()).toBeVisible();
  }
  expect(blocked).toEqual([]);
});
