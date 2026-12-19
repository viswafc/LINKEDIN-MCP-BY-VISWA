import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/App.js";
import { LandingPage } from "../src/pages/LandingPage.js";

describe("Web Application Foundation", () => {
  it("renders loading state, accessible navigation, and live backend connectivity", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v1/system/info")) {
        return new Response(
          JSON.stringify({
            name: "LINKEDIN MCP BY VISWA",
            tagline: "Connect once. Manage through any compatible AI.",
            version: "0.1.0",
            phase: "Phase 1 — Project Foundation and Core Infrastructure",
            environment: "test",
            capabilities: {
              implemented: ["rest-health-liveness"],
              linkedinIntegration: {
                available: false,
                oauthConfigured: false,
                message: "Not implemented",
              },
            },
            mcp: {
              enabled: true,
              transport: "streamable-http",
              mode: "local-development-only",
            },
            timestamp: new Date().toISOString(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response(
        JSON.stringify({
          status: "ready",
          checks: { database: "up" },
          timestamp: new Date().toISOString(),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    expect(screen.getByRole("navigation", { name: "Primary navigation" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Checking backend API/);

    await waitFor(() => {
      expect(screen.getByText(/Connected \(v0\.1\.0\)/)).toBeInTheDocument();
    });

    expect(screen.getByText("Ready")).toBeInTheDocument();
    expect(screen.getByText("Not Configured")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Connect LinkedIn/i })).not.toBeInTheDocument();

    vi.unstubAllGlobals();
  });

  it("displays an error alert when the backend API is unreachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("Network connection refused");
      }),
    );

    render(<LandingPage />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Backend unreachable/);
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/Network connection refused/);

    vi.unstubAllGlobals();
  });

  it("handles HTTP 500 error and renders not_configured / unavailable DB states on refresh", async () => {
    let callCount = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v1/system/info")) {
        callCount += 1;
        if (callCount === 1) {
          return new Response("Internal Server Error", { status: 500 });
        }
        return new Response(
          JSON.stringify({
            name: "LINKEDIN MCP BY VISWA",
            tagline: "Connect once. Manage through any compatible AI.",
            version: "0.1.0",
            phase: "Phase 1",
            environment: "test",
            capabilities: {
              implemented: ["rest-health-liveness"],
              linkedinIntegration: {
                available: false,
                oauthConfigured: false,
                message: "Not implemented",
              },
            },
            mcp: {
              enabled: false,
              transport: "streamable-http",
              mode: "local-development-only",
            },
            timestamp: new Date().toISOString(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response(
        JSON.stringify({
          status: "not_ready",
          checks: { database: callCount === 2 ? "not_configured" : "down" },
          timestamp: new Date().toISOString(),
        }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      );
    });

    vi.stubGlobal("fetch", fetchMock);
    render(<LandingPage />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/HTTP 500/);
    });

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => {
      expect(screen.getAllByText("Not Configured").length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getByText("Disabled")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => {
      expect(screen.getByText("Unavailable")).toBeInTheDocument();
    });

    vi.unstubAllGlobals();
  });
});
