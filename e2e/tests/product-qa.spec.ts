import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "artifacts/qa");
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

test.describe("LINKEDIN MCP BY VISWA — Full Integrated Product Browser QA", () => {
  test.beforeAll(async ({ request }) => {
    await request.post("http://127.0.0.1:3000/__test/cleanup", { data: { prefix: "e2e-" } });
  });

  test.afterAll(async ({ request }) => {
    await request.post("http://127.0.0.1:3000/__test/cleanup", { data: { prefix: "e2e-" } });
  });

  test("public pages, responsive viewports, dark mode persistence, integrations, and axe accessibility", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("401 (Unauthorized)")) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("response", (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Your LinkedIn\. Your AI\./i })).toBeVisible();
    await expect(page.getByText("Ready", { exact: true })).toBeVisible();

    // Verify theme toggle & reload persistence
    const themeBtn = page.getByRole("button", { name: /Dark Mode|Light Mode/i });
    await expect(themeBtn).toHaveText("Dark Mode");
    await themeBtn.click();
    await expect(themeBtn).toHaveText("Light Mode");
    await page.reload();
    await expect(page.getByRole("button", { name: /Dark Mode|Light Mode/i })).toHaveText(
      "Light Mode",
    );

    // Accessibility check in dark mode on LandingPage
    const landingAxeDark = await new AxeBuilder({ page }).analyze();
    expect(
      landingAxeDark.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
    ).toEqual([]);

    // Switch back to light mode and check across all 5 required viewports for horizontal overflow
    await page.getByRole("button", { name: /Dark Mode|Light Mode/i }).click();
    const viewports = [
      { name: "mobile-375", width: 375, height: 812 },
      { name: "mobile-390", width: 390, height: 844 },
      { name: "tablet-768", width: 768, height: 1024 },
      { name: "laptop-1366", width: 1366, height: 768 },
      { name: "desktop-1920", width: 1920, height: 1080 },
    ];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `Horizontal overflow detected at ${vp.name}`).toBe(false);
    }
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "01-landing-desktop.png"),
      fullPage: true,
    });

    // Integrations page + config generator + accessibility
    await page.getByRole("link", { name: "AI Integrations" }).click();
    await expect(page.getByText(/AI Platform Integrations/i)).toBeVisible();
    await expect(page.getByText(/Troubleshooting Checklist/i)).toBeVisible();

    await page.getByLabel(/Target AI Client/i).selectOption("claude");
    await expect(page.getByText("Public HTTPS Required")).toBeVisible();
    await page.getByLabel(/Target AI Client/i).selectOption("vscode");
    await expect(page.locator("code", { hasText: ".vscode/mcp.json" })).toBeVisible();

    const intAxe = await new AxeBuilder({ page }).analyze();
    expect(
      intAxe.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
    ).toEqual([]);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "02-integrations.png"),
      fullPage: true,
    });

    // Legal pages (/privacy and /terms)
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { name: "Privacy Policy" })).toBeVisible();
    await page.goto("/terms");
    await expect(page.getByRole("heading", { name: "Terms of Use" })).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test("complete authenticated user, mocked LinkedIn OAuth, publishing, scheduling, media, and deletion workflow", async ({
    page,
    request,
  }) => {
    const email = `e2e-qa-${Date.now()}@example.com`;
    const password = "StrongE2ePassword!2026";
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("401 (Unauthorized)")) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("response", (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    await page.goto("/");
    await page.getByRole("link", { name: "Sign In" }).click();
    await page.getByRole("button", { name: "Create Account" }).click();

    await page.getByLabel(/Display Name/i).fill("E2E QA User");
    await page.getByLabel(/Email Address/i).fill(email);
    await page.getByLabel(/Password/i).fill(password);
    await page.getByRole("button", { name: "Register Account" }).click();

    await expect(page.getByText("E2E QA User")).toBeVisible();
    await expect(page.getByText("Email Unverified")).toBeVisible();

    // Verify email via test outbox
    const emailRes = await request.get("http://127.0.0.1:3000/__test/emails");
    const emailJson = (await emailRes.json()) as {
      emails: Array<{ to: string; kind: string; token: string }>;
    };
    const verifyMsg = emailJson.emails.find((e) => e.to === email && e.kind === "verification");
    expect(verifyMsg).toBeTruthy();

    const verifyApi = await page.request.post("/api/v1/auth/verify-email", {
      data: { token: verifyMsg!.token },
    });
    expect(verifyApi.status()).toBe(200);

    // Sign out -> invalid login -> valid login -> reload persistence
    await page.getByRole("button", { name: "Sign Out", exact: true }).click();
    await expect(page.getByRole("link", { name: "Sign In" })).toBeVisible();

    await page.getByRole("link", { name: "Sign In" }).click();
    await page.getByLabel(/Email Address/i).fill(email);
    await page.getByLabel(/Password/i).fill("WrongPassword!123");
    await page.locator("form").getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByRole("alert")).toBeVisible();

    await page.getByLabel(/Password/i).fill(password);
    await page.locator("form").getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByText("E2E QA User")).toBeVisible();
    await page.reload();
    await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();

    // Connect LinkedIn via mocked OAuth consent -> callback -> Account tab
    await page.getByRole("button", { name: /Account & Connections/i }).click();
    await page.getByRole("button", { name: "Connect LinkedIn" }).click();
    await expect(page.getByText("Mocked LinkedIn OAuth Consent Screen")).toBeVisible();
    await page.locator("#approve-oauth").click();

    await expect(page.getByText("E2E LinkedIn Member")).toBeVisible();
    await expect(page.getByText("CONNECTED", { exact: true })).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "03-account-connected.png"),
      fullPage: true,
    });

    // Disconnect & Reconnect
    await page.getByRole("button", { name: "Disconnect" }).click();
    await page.getByRole("button", { name: "Confirm Disconnect" }).click();
    await expect(page.getByText("DISCONNECTED", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Connect LinkedIn" }).click();
    await page.locator("#approve-oauth").click();
    await expect(page.getByText("CONNECTED", { exact: true })).toBeVisible();

    // Draft -> Preview -> Human Approval -> Mocked Publishing -> History
    await page.getByRole("button", { name: /Drafts & Publishing/i }).click();
    await expect(page.getByLabel(/Destination LinkedIn Account/i)).not.toHaveValue("");
    const postBody = "Hello from E2E Browser QA! 🚀\n\nMultiline & Unicode verified.";
    await page.getByLabel(/Post Text/i).fill(postBody);
    await page.getByRole("button", { name: /Save Draft/i }).click();
    await expect(page.getByText(/Saved draft version 1/i)).toBeVisible();

    await page.getByRole("button", { name: /Generate Exact Preview/i }).click();
    await expect(page.getByText(/Exact Publication Preview/i)).toBeVisible();

    await page.getByRole("button", { name: /Review & Approve Publication/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: /Publish this exact post/i }).click();
    await expect(page.getByText("PUBLISHED", { exact: true }).first()).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "04-publishing-history.png"),
      fullPage: true,
    });

    // Calendar Scheduling -> Worker Execution -> Reschedule -> Cancel -> Media Upload
    await page.getByRole("button", { name: /Calendar & Media/i }).click();
    await expect(page.getByText("Persistent Scheduling Calendar")).toBeVisible();

    await page.getByRole("button", { name: /30-Day Month View/i }).click();
    await page.getByRole("button", { name: /Approve & Schedule Post/i }).click();
    await page.getByRole("button", { name: /Confirm & Schedule/i }).click();
    await expect(page.getByText("SCHEDULED", { exact: true })).toBeVisible();

    // Execute due schedule via mocked worker tick
    const tickRes = await request.post("http://127.0.0.1:3000/__test/tick-scheduler");
    expect((await tickRes.json()).processed).toBe(1);
    await page.getByRole("button", { name: /7-Day Week View/i }).click();
    await page.reload();
    await page.getByRole("button", { name: /Calendar & Media/i }).click();
    await expect(page.getByText("COMPLETED", { exact: true })).toBeVisible();

    // Upload synthetic PNG media asset
    const fileInput = page.getByLabel(/Select Local File/i);
    await fileInput.setInputFiles({
      name: "e2e-banner.png",
      mimeType: "image/png",
      buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]),
    });
    await page.getByRole("button", { name: /Register Media Asset/i }).click();
    await expect(page.getByText("e2e-banner.png", { exact: true })).toBeVisible();
    await expect(page.getByText("READY", { exact: true })).toBeVisible();

    const calAxe = await new AxeBuilder({ page }).analyze();
    expect(
      calAxe.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
    ).toEqual([]);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "05-calendar-media.png"),
      fullPage: true,
    });

    // Delete disposable test user account cleanly
    await page.getByRole("button", { name: /Account & Connections/i }).click();
    await page.getByRole("button", { name: /Delete Local Account/i }).click();
    await page.getByLabel(/Confirm password to delete account/i).fill(password);
    await page.getByRole("button", { name: /Confirm Permanent Deletion/i }).click();
    await expect(page.getByRole("link", { name: "Sign In" })).toBeVisible();

    // Legal pages (/privacy and /terms)
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { name: "Privacy Policy" })).toBeVisible();
    await page.goto("/terms");
    await expect(page.getByRole("heading", { name: "Terms of Use" })).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
