# Contributing to LINKEDIN MCP BY VISWA

Thank you for your interest in contributing!

## Development Workflow

1. Branch from `main` using descriptive names (`feat/<scope>`, `fix/<scope>`, `docs/<scope>`).
2. Follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `security:`).
3. Ensure all local checks pass before opening a Pull Request:
   ```bash
   npm run check
   ```
   (`format:check`, `lint`, `typecheck`, `test`, `build`).
4. Never commit `.env` files, API tokens, or real LinkedIn credentials.
5. Keep Phase boundaries respected: do not introduce fake LinkedIn publishing stubs or bypass human approval invariants.

## Licensing Notice

MIT is the proposed license, pending owner confirmation. No license grant is implied until a `LICENSE` file is added by the repository owner.
