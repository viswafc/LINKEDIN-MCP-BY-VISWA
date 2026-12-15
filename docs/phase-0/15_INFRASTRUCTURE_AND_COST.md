# 15 — Infrastructure & Cost Analysis

**Verification Date:** 2026-12-15  
**Note:** Costs are derived from official provider pricing pages verified on 2026-12-15. Zero-cost production hosting is **not** claimed for always-on workloads.

---

## 1. Free-Tier & Low-Cost Provider Audit

| Component              | Provider                          | Monthly Cost   | Free-Tier Limits & Restrictions                                                                           | Always-On?      | CC Req?               | Verdict                        |
| ---------------------- | --------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------- | --------------- | --------------------- | ------------------------------ |
| **Local HTTPS Tunnel** | Cloudflare Tunnel (`cloudflared`) | **$0**         | Up to 1,000 tunnels, 50 Zero Trust seats, unlimited normal web traffic (no heavy binary streaming abuse). | Local machine   | No                    | **Best for Local Dev**         |
| **PostgreSQL**         | **Neon Free**                     | **$0**         | 1 GB/project, 100 CU-hours/mo, scales to zero (wakes in ~hundreds of ms), **no expiration**.              | Serverless      | No                    | **Best $0 Postgres**           |
| **PostgreSQL**         | Supabase Free                     | **$0**         | 500 MB DB, 5 GB egress, **pauses after 7 days inactivity**.                                               | Pauses if idle  | No                    | Backup option                  |
| **PostgreSQL**         | Render Free Postgres              | **$0**         | 1 GB storage, **expires & deletes after 30 days**.                                                        | 30-day limit    | No                    | **Reject for persistent use**  |
| **Web Compute**        | Render Free Web Service           | **$0**         | 750 hrs/mo, **sleeps after 15m inactivity (~1m cold start)**.                                             | **No (sleeps)** | No                    | **MVP demo only (no cron)**    |
| **Web + Worker**       | **Fly.io**                        | **~$2.19+/mo** | No permanent free tier (short trial only); `shared-cpu-1x` 256MB always-on ~$2.19/mo + $0.15/GB volume.   | **Yes**         | Yes                   | **Best Lowest-Cost Always-On** |
| **Web + Worker**       | **Railway Hobby**                 | **$7/mo**      | Includes $7 usage credits; overages metered. (Free tier is $5 one-time/limited credit).                   | **Yes**         | Yes                   | **Great DX for MVP/Prod**      |
| **Object Storage**     | **Cloudflare R2 Free**            | **$0**         | 10 GB-mo storage, 1M Class A ops, 10M Class B ops, **$0 egress**.                                         | Yes             | Card on file (varies) | **Best for Phase 6 Media**     |
| **CI/CD**              | GitHub Actions                    | **$0**         | Unlimited for public repos; 2,000 mins/mo for private repos.                                              | N/A             | No                    | **Standard**                   |

---

## 2. Three Deployment Scenarios

### Scenario 1: Local Development ($0/month)

- **Setup:** Node.js + local PostgreSQL (or Neon Free) + `cloudflared` tunnel exposing `https://<random>.trycloudflare.com/mcp`.
- **Cost:** **$0/month**.
- **Suitability:** Full MVP development and testing with Claude, Cursor, VS Code, and ChatGPT Developer Mode.

### Scenario 2: Lowest-Cost Public MVP ($0 – $7/month)

- **Option A ($0/mo, Demo-Only):** Render Free Web Service + Neon Free Postgres. _Caveat:_ 1-minute cold starts after 15m idle; **cannot run reliable scheduled posts**.
- **Option B (~$2.50 – $7/mo, Reliable):** Fly.io (`shared-cpu-1x`, 256–512 MB) or Railway Hobby ($7/mo) + Neon Free Postgres + Cloudflare R2 Free + Custom Domain (~$10–$15/year).
- **Suitability:** Reliable public MCP endpoint + persistent `pg-boss` worker.

### Scenario 3: Production-Ready Scalable Deployment

- **Small (~100 MAU, ~1,000 posts/mo):** Railway Pro or Fly.io (1 GB API + 512 MB Worker: ~$15–$20/mo) + Neon Launch (~$5–$10/mo) + Cloudflare R2 ($0 within free tier) + Domain ($1/mo amortized) = **~$21–$31/month**.
- **Medium (~2,500 MAU, ~25,000 posts/mo):** 2x API containers + dedicated worker (~$40/mo) + Neon/Managed Postgres with PITR backups (~$25–$40/mo) + R2 (~$2/mo) + Managed Logging/Monitoring (~$0–$20/mo) = **~$67–$102/month**.
- **Larger (10,000+ MAU):** Auto-scaled compute + HA Postgres + WAF/Observability = **~$200+/month** (plus legal/entity review for LinkedIn Community Management API if org pages are supported).
