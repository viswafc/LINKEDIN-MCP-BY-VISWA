# 03 — Technology & Dependency Decisions

| Package                                            | Version Spec                  | Layer         | Justification                                                                                           |
| -------------------------------------------------- | ----------------------------- | ------------- | ------------------------------------------------------------------------------------------------------- |
| `express`                                          | `^5.1.0`                      | API           | Official MCP Express adapter (`@modelcontextprotocol/express`) integration and async error propagation. |
| `@modelcontextprotocol/server`                     | `^2.5.0`                      | MCP           | Official MCP v2 TypeScript server SDK (`McpServer`, `createMcpHandler`, `structuredContent`).           |
| `@modelcontextprotocol/express`                    | `^2.0.2`                      | MCP Security  | Built-in `hostHeaderValidation` and `originValidation` for DNS rebinding protection.                    |
| `@modelcontextprotocol/node`                       | `^2.1.2`                      | MCP Adapter   | `toNodeHandler` web-standard-to-Node adapter.                                                           |
| `@modelcontextprotocol/client`                     | `^2.5.0`                      | Dev/Test      | Official `Client` + `StreamableHTTPClientTransport` for genuine protocol tests.                         |
| `prisma` / `@prisma/client` / `@prisma/adapter-pg` | `^7.10.1`                     | Database      | Latest stable Prisma 7 (`prev` tag, avoiding `8.0.0-rc.*`); uses `pg` driver adapter.                   |
| `pg`                                               | `^8.16.0`                     | Database      | Standard PostgreSQL client pool.                                                                        |
| `zod`                                              | `^4.3.0`                      | Validation    | Shared runtime validation across env, REST, MCP tool I/O, and frontend API client.                      |
| `helmet`, `cors`, `express-rate-limit`             | `^8.1.0`, `^2.8.5`, `^7.5.0`  | Security      | Standard HTTP hardening, origin allowlist, and rate limiting.                                           |
| `pino` / `pino-pretty`                             | `^9.7.0` / `^13.0.0`          | Observability | Low-overhead structured JSON logging with path-based secret redaction.                                  |
| `react`, `vite`, `tailwindcss`                     | `^19.1.0`, `^6.3.5`, `^4.1.4` | Web UI        | Minimal, fast SPA shell with accessible Tailwind styling.                                               |
| `vitest`, `supertest`, `@testing-library/react`    | `^4.0.0`, `^7.1.0`, `^16.3.0` | Testing       | Unified workspace unit, HTTP, MCP, and UI testing.                                                      |
| `eslint`, `prettier`, `typescript`                 | `^9.26.0`, `^3.5.3`, `^5.8.3` | Tooling       | Strict formatting, linting (`no-explicit-any`), and type safety.                                        |

_Note:_ Scheduling (`pg-boss`), AI provider SDKs, and OAuth/encryption libraries are intentionally omitted until Phases 2 and 6.
