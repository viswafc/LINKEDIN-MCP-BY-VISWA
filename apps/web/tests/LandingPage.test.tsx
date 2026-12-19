import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/App.js";
import { LandingPage } from "../src/pages/LandingPage.js";
import { PrivacyPolicyPage, TermsOfUsePage } from "../src/pages/LegalPages.js";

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

  it("handles interactive landing CTAs, clipboard copy, and live-enabled system status", async () => {
    const onNavigate = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/system/info")) {
          return new Response(
            JSON.stringify({
              name: "LINKEDIN MCP BY VISWA",
              tagline: "Your LinkedIn. Your AI. Your control.",
              version: "1.0.0",
              phase: "v1.0.0 — Production Release",
              environment: "production",
              capabilities: {
                implemented: ["rest-health-liveness", "linkedin-oauth2", "mcp-streamable-http"],
                linkedinIntegration: {
                  available: true,
                  oauthConfigured: true,
                  livePublishEnabled: true,
                  message: "Connected and live publishing enabled",
                },
              },
              mcp: {
                enabled: true,
                transport: "streamable-http",
                mode: "authenticated-oauth21",
                toolCount: 28,
                endpointPath: "/mcp",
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
      }),
    );

    render(<LandingPage onNavigate={onNavigate} />);

    await waitFor(() => {
      expect(screen.getByText(/Connected \(v1\.0\.0\)/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Copy MCP URL" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole("button", { name: "Copied!" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Claude" }));
    expect(screen.getByText(/Claude Desktop & Claude Code/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Cursor & VS Code" }));
    expect(screen.getByText(/Cursor & VS Code Remote MCP/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Gemini CLI" }));
    expect(screen.getByText(/Gemini CLI & Custom Agents/i)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Get Started" })[0]!);
    fireEvent.click(screen.getByRole("button", { name: /Open Config Generator/i }));
    fireEvent.click(screen.getByRole("button", { name: "Privacy Policy" }));
    fireEvent.click(screen.getByRole("button", { name: "Terms of Use" }));

    expect(onNavigate).toHaveBeenCalledWith("account");
    expect(onNavigate).toHaveBeenCalledWith("integrations");
    expect(onNavigate).toHaveBeenCalledWith("privacy");
    expect(onNavigate).toHaveBeenCalledWith("terms");

    vi.unstubAllGlobals();
  });

  it("renders PrivacyPolicyPage and TermsOfUsePage with navigation actions", () => {
    const onBackHome = vi.fn();
    const { rerender } = render(<PrivacyPolicyPage onBackHome={onBackHome} />);
    expect(screen.getByRole("heading", { name: "Privacy Policy" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Back to Home/i }));
    expect(onBackHome).toHaveBeenCalledTimes(1);

    rerender(<TermsOfUsePage onBackHome={onBackHome} />);
    expect(screen.getByRole("heading", { name: "Terms of Use" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Back to Home/i }));
    expect(onBackHome).toHaveBeenCalledTimes(2);
  });

  it("navigates across /, /integrations, /privacy, /terms, and /account via App header and footer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/system/info")) {
          return new Response(
            JSON.stringify({
              name: "LINKEDIN MCP BY VISWA",
              tagline: "Your LinkedIn. Your AI. Your control.",
              version: "1.0.0",
              phase: "v1.0.0 — Production Release",
              environment: "test",
              capabilities: {
                implemented: ["rest-health-liveness"],
                linkedinIntegration: {
                  available: true,
                  oauthConfigured: true,
                  livePublishEnabled: false,
                  message: "Configured",
                },
              },
              mcp: {
                enabled: true,
                transport: "streamable-http",
                mode: "authenticated-oauth21",
                toolCount: 28,
                endpointPath: "/mcp",
              },
              timestamp: new Date().toISOString(),
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/health/ready")) {
          return new Response(
            JSON.stringify({
              status: "ready",
              checks: { database: "up" },
              timestamp: new Date().toISOString(),
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "No" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Connected \(v1\.0\.0\)/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("link", { name: "Privacy Policy" }));
    expect(screen.getByRole("heading", { name: "Privacy Policy" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Terms of Use" }));
    expect(screen.getByRole("heading", { name: "Terms of Use" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "AI Integrations" }));
    expect(window.location.pathname).toBe("/integrations");
    expect(screen.getByRole("link", { name: "AI Integrations" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Features" })).not.toHaveAttribute("aria-current");

    fireEvent.click(screen.getByRole("link", { name: "Features" }));
    expect(window.location.pathname).toBe("/");
    expect(screen.getByRole("link", { name: "Features" })).toHaveAttribute("aria-current", "true");

    fireEvent.click(screen.getByRole("link", { name: "How It Works" }));
    expect(screen.getByRole("link", { name: "How It Works" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(screen.getByRole("link", { name: "Features" })).not.toHaveAttribute("aria-current");

    fireEvent.click(screen.getByRole("link", { name: "Security" }));
    expect(screen.getByRole("link", { name: "Security" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "How It Works" })).not.toHaveAttribute("aria-current");
    fireEvent.click(screen.getByRole("button", { name: /Dark Mode|Light Mode/ }));
    fireEvent.click(screen.getByRole("link", { name: "Get Started" }));
    expect(window.location.pathname).toBe("/account");

    window.history.pushState(null, "", "/privacy");
    fireEvent(window, new PopStateEvent("popstate"));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Privacy Policy" })).toBeInTheDocument();
    });

    window.history.pushState(null, "", "/");
    vi.unstubAllGlobals();
  });

  it("updates active nav indicator via IntersectionObserver scroll-spy and hashchange", async () => {
    let observerCallback:
      ((entries: Array<{ isIntersecting: boolean; target: Element }>) => void) | null = null;
    class MockIntersectionObserver {
      constructor(cb: (entries: Array<{ isIntersecting: boolean; target: Element }>) => void) {
        observerCallback = cb;
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me")) {
          return new Response(JSON.stringify({ error: { message: "Unauthorized" } }), {
            status: 401,
          });
        }
        return new Response(JSON.stringify({ version: "1.0.0", mcp: { toolCount: 28 } }), {
          status: 200,
        });
      }),
    );

    window.history.pushState(null, "", "/");
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Features" })).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(document.getElementById("security")).not.toBeNull();
    });
    const securitySection = document.getElementById("security")!;
    expect(observerCallback).not.toBeNull();

    act(() => {
      observerCallback!([{ isIntersecting: true, target: securitySection! }]);
    });
    expect(screen.getByRole("link", { name: "Security" })).toHaveAttribute("aria-current", "true");

    window.history.pushState(null, "", "/#how-it-works");
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(screen.getByRole("link", { name: "How It Works" })).toHaveAttribute(
      "aria-current",
      "true",
    );

    window.history.pushState(null, "", "/integrations");
    fireEvent(window, new PopStateEvent("popstate"));
    window.history.pushState(null, "", "/");
    fireEvent(window, new PopStateEvent("popstate"));

    // Brand click navigates home
    fireEvent.click(screen.getByRole("link", { name: /LinkedIn MCP logo/i }));
    expect(window.location.pathname).toBe("/");

    // ?googleError= surfaces on auth view cleanly
    window.history.pushState(null, "", "/?googleError=Access+denied");
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText("Access denied")).toBeInTheDocument();
    });
    window.history.pushState(null, "", "/");

    vi.unstubAllGlobals();
  });
});
