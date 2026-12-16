import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { parseEnv } from "../../src/config/env.js";
import { createDatabaseClient, type DatabaseClient } from "../../src/infrastructure/database.js";
import { createLogger } from "../../src/infrastructure/logger.js";
import type { LinkedInProviderAdapter } from "../../src/modules/linkedin/linkedinProvider.js";
import type {
  LinkedInPublishingProvider,
  ProviderPublishOutcome,
} from "../../src/modules/linkedin/linkedinPublishingProvider.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

const testDbUrl = process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"];

describe.skipIf(!testDbUrl)("Phase 3 Publishing Engine (Live PostgreSQL + Mocked Provider)", () => {
  let db: DatabaseClient;
  const testPrefix = `pub-${Date.now()}`;

  const mockOAuthProvider: LinkedInProviderAdapter = {
    buildAuthorizationUrl: (p) =>
      `https://www.linkedin.com/oauth/v2/authorization?state=${p.state}`,
    exchangeAuthorizationCode: async (p) => ({
      access_token: `mock-li-publishing-token-secret-${p.code}`,
      expires_in: 5_184_000,
      scope: "openid profile email w_member_social",
    }),
    fetchUserInfo: async (accessToken) => ({
      sub: `sub-${testPrefix}-${accessToken.slice(-6)}`,
      name: "Publisher User",
      email: "pub@example.com",
    }),
  };

  let nextOutcome: ProviderPublishOutcome = {
    kind: "PUBLISHED",
    providerPostId: "urn:li:share:1001",
    statusCode: 201,
    requestId: "li-req-1",
  };

  const publishSpy = vi.fn(async () => nextOutcome);
  const mockPubProvider: LinkedInPublishingProvider = {
    isLiveHttpProvider: false,
    publishTextPost: publishSpy,
  };

  const sharedSessionSecret = randomBytes(32).toString("hex");
  const sharedJwtSecret = randomBytes(32).toString("hex");
  const sharedEncryptionKey = randomBytes(32).toString("base64");

  function makeTestApp(
    overridePubProvider?: LinkedInPublishingProvider,
    envOverrides?: Record<string, string>,
  ) {
    const config = parseEnv({
      NODE_ENV: "test",
      TEST_DATABASE_URL: testDbUrl,
      SESSION_SECRET: sharedSessionSecret,
      JWT_SIGNING_SECRET: sharedJwtSecret,
      CREDENTIAL_ENCRYPTION_KEY: sharedEncryptionKey,
      LINKEDIN_CLIENT_ID: "cid",
      LINKEDIN_CLIENT_SECRET: "csec",
      LINKEDIN_LIVE_PUBLISH_ENABLED: "false",
      MCP_ENABLED: "false",
      ...envOverrides,
    });
    return createApp({
      config,
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      db,
      linkedInProvider: mockOAuthProvider,
      linkedInPublishingProvider: overridePubProvider ?? mockPubProvider,
    });
  }

  beforeAll(async () => {
    db = createDatabaseClient(testDbUrl);
  });

  afterAll(async () => {
    if (db.prisma) {
      const users = await db.prisma.user.findMany({
        where: { email: { startsWith: testPrefix } },
        select: { id: true },
      });
      const userIds = users.map((u) => u.id);
      if (userIds.length > 0) {
        await db.prisma.publicationAttempt.deleteMany({
          where: { publication: { ownerUserId: { in: userIds } } },
        });
        await db.prisma.publication.deleteMany({
          where: { ownerUserId: { in: userIds } },
        });
        await db.prisma.idempotencyRecord.deleteMany({
          where: { ownerUserId: { in: userIds } },
        });
        await db.prisma.publicationApproval.deleteMany({
          where: { ownerUserId: { in: userIds } },
        });
        await db.prisma.postDraft.updateMany({
          where: { ownerUserId: { in: userIds } },
          data: { currentVersionId: null },
        });
        await db.prisma.postDraftVersion.deleteMany({
          where: { draft: { ownerUserId: { in: userIds } } },
        });
        await db.prisma.postDraft.deleteMany({
          where: { ownerUserId: { in: userIds } },
        });
        await db.prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    }
    await db.disconnect();
  });

  it("executes draft versioning, preview, human approval, idempotent publish, history, and tenant isolation", async () => {
    const { app } = makeTestApp();
    publishSpy.mockClear();

    // Setup User A + LinkedIn connection
    const agentA = request.agent(app);
    const regA = await agentA.post("/api/v1/auth/register").send({
      email: `${testPrefix}-a@example.com`,
      password: randomBytes(16).toString("hex"),
      displayName: "User A",
    });
    const csrfA = regA.body.csrfToken as string;

    const connA = await agentA.post("/api/v1/linkedin/connect").set("x-csrf-token", csrfA);
    const stateA = new URL(connA.body.authorizeUrl as string).searchParams.get("state")!;
    const cbA = await agentA
      .get("/api/v1/linkedin/oauth/callback")
      .query({ state: stateA, code: "code-a" });
    const accountIdA = cbA.body.account.id as string;

    // Setup User B
    const agentB = request.agent(app);
    const regB = await agentB.post("/api/v1/auth/register").send({
      email: `${testPrefix}-b@example.com`,
      password: randomBytes(16).toString("hex"),
      displayName: "User B",
    });
    const csrfB = regB.body.csrfToken as string;

    // 1. Create Draft v1, Edit -> v2, Stale Edit -> 409, Restore v1 -> v3
    const createRes = await agentA
      .post("/api/v1/drafts")
      .set("x-csrf-token", csrfA)
      .send({ linkedAccountId: accountIdA, text: "Initial post v1", visibility: "PUBLIC" });
    expect(createRes.status).toBe(201);
    const draftId = createRes.body.draft.id as string;

    const editRes = await agentA
      .patch(`/api/v1/drafts/${draftId}`)
      .set("x-csrf-token", csrfA)
      .send({ text: "Updated post v2", expectedVersionCount: 1 });
    expect(editRes.status).toBe(200);
    expect(editRes.body.draft.versionCount).toBe(2);

    // Optimistic concurrency conflict on stale expectedVersionCount
    const staleRes = await agentA
      .patch(`/api/v1/drafts/${draftId}`)
      .set("x-csrf-token", csrfA)
      .send({ text: "Stale edit", expectedVersionCount: 1 });
    expect(staleRes.status).toBe(409);

    const versionsRes = await agentA.get(`/api/v1/drafts/${draftId}/versions`);
    expect(versionsRes.status).toBe(200);
    expect(versionsRes.body.versions).toHaveLength(2);
    const v1Id = versionsRes.body.versions[1].id as string;

    const restoreRes = await agentA
      .post(`/api/v1/drafts/${draftId}/restore`)
      .set("x-csrf-token", csrfA)
      .send({ versionId: v1Id, expectedVersionCount: 2 });
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.draft.versionCount).toBe(3);
    const v3Id = restoreRes.body.draft.currentVersionId as string;

    // 2. Multi-tenant isolation: User B cannot read/edit/preview/approve User A's draft
    expect((await agentB.get(`/api/v1/drafts/${draftId}`)).status).toBe(404);
    expect(
      (await agentB.post(`/api/v1/drafts/${draftId}/preview`).set("x-csrf-token", csrfB).send({}))
        .status,
    ).toBe(404);
    expect(
      (
        await agentB
          .post(`/api/v1/drafts/${draftId}/approvals`)
          .set("x-csrf-token", csrfB)
          .send({ draftVersionId: v3Id, confirmExactContent: true })
      ).status,
    ).toBe(404);

    // 3. Preview & Approval
    const previewRes = await agentA
      .post(`/api/v1/drafts/${draftId}/preview`)
      .set("x-csrf-token", csrfA)
      .send({});
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.preview.published).toBe(false);
    expect(previewRes.body.preview.validation.accountReady).toBe(true);

    const appRes = await agentA
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrfA)
      .send({ draftVersionId: v3Id, confirmExactContent: true });
    expect(appRes.status).toBe(201);
    const approvalId = appRes.body.approval.id as string;

    // 4. Concurrent publish with same idempotencyKey -> 1 provider call
    const idemKey = `idem-${Date.now()}-1`;
    const [p1, p2] = await Promise.all([
      agentA
        .post("/api/v1/publications")
        .set("x-csrf-token", csrfA)
        .send({ approvalId, idempotencyKey: idemKey }),
      agentA
        .post("/api/v1/publications")
        .set("x-csrf-token", csrfA)
        .send({ approvalId, idempotencyKey: idemKey }),
    ]);
    expect([p1.status, p2.status].sort((a, b) => a - b)).toEqual([201, 409]);
    expect(publishSpy).toHaveBeenCalledTimes(1);

    // Replay with same idempotencyKey returns existing publication without calling provider
    const replayRes = await agentA
      .post("/api/v1/publications")
      .set("x-csrf-token", csrfA)
      .send({ approvalId, idempotencyKey: idemKey });
    expect(replayRes.status).toBe(201);
    expect(replayRes.body.publication.providerPostId).toBe("urn:li:share:1001");
    expect(publishSpy).toHaveBeenCalledTimes(1);

    // Reusing consumed approval with a NEW idempotencyKey is rejected
    const reuseApproval = await agentA
      .post("/api/v1/publications")
      .set("x-csrf-token", csrfA)
      .send({ approvalId, idempotencyKey: `idem-${Date.now()}-2` });
    expect(reuseApproval.status).toBe(409);

    // Publication history & token non-exposure
    const histRes = await agentA.get("/api/v1/publications");
    expect(histRes.status).toBe(200);
    expect(histRes.body.publications).toHaveLength(1);
    expect(JSON.stringify(histRes.body)).not.toContain("mock-li-publishing-token-secret");
    expect((await agentB.get("/api/v1/publications")).body.publications).toHaveLength(0);
  });

  it("handles approval invalidation on edit, revocation, expiration, OUTCOME_UNKNOWN, and live flag", async () => {
    const { app } = makeTestApp();
    publishSpy.mockClear();

    const agent = request.agent(app);
    const edgePassword = randomBytes(16).toString("hex");
    const reg = await agent.post("/api/v1/auth/register").send({
      email: `${testPrefix}-edge@example.com`,
      password: edgePassword,
      displayName: "Edge User",
    });
    const csrf = reg.body.csrfToken as string;

    const conn = await agent.post("/api/v1/linkedin/connect").set("x-csrf-token", csrf);
    const state = new URL(conn.body.authorizeUrl as string).searchParams.get("state")!;
    const cb = await agent
      .get("/api/v1/linkedin/oauth/callback")
      .query({ state, code: "code-edge" });
    const accountId = cb.body.account.id as string;

    const d = await agent
      .post("/api/v1/drafts")
      .set("x-csrf-token", csrf)
      .send({ linkedAccountId: accountId, text: "Edge draft v1", visibility: "PUBLIC" });
    const draftId = d.body.draft.id as string;
    const v1Id = d.body.draft.currentVersionId as string;

    // Approve v1, then edit draft -> v1 approval auto-revoked!
    const app1 = await agent
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: v1Id, confirmExactContent: true });
    const app1Id = app1.body.approval.id as string;

    const d2 = await agent
      .patch(`/api/v1/drafts/${draftId}`)
      .set("x-csrf-token", csrf)
      .send({ text: "Edited draft v2", expectedVersionCount: 1 });
    const v2Id = d2.body.draft.currentVersionId as string;

    const app1Check = await agent.get(`/api/v1/approvals/${app1Id}`);
    expect(app1Check.body.approval.status).toBe("REVOKED");

    // Approve v2 and explicitly revoke
    const app2 = await agent
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: v2Id, confirmExactContent: true });
    const revokeRes = await agent
      .post(`/api/v1/approvals/${app2.body.approval.id}/revoke`)
      .set("x-csrf-token", csrf);
    expect(revokeRes.body.approval.status).toBe("REVOKED");

    // Approve v2, simulate OUTCOME_UNKNOWN from provider -> never auto-retried
    const app3 = await agent
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: v2Id, confirmExactContent: true });
    nextOutcome = {
      kind: "OUTCOME_UNKNOWN",
      errorCategory: "OUTCOME_UNKNOWN",
      statusCode: null,
      requestId: null,
      safeMessage: "Timeout",
    };
    const unkKey = `idem-unk-${Date.now()}`;
    const unkRes = await agent
      .post("/api/v1/publications")
      .set("x-csrf-token", csrf)
      .send({ approvalId: app3.body.approval.id, idempotencyKey: unkKey });
    expect(unkRes.status).toBe(200);
    expect(unkRes.body.publication.status).toBe("OUTCOME_UNKNOWN");
    expect(publishSpy).toHaveBeenCalledTimes(1);

    // Replaying same idempotencyKey does NOT retry provider
    const unkReplay = await agent
      .post("/api/v1/publications")
      .set("x-csrf-token", csrf)
      .send({ approvalId: app3.body.approval.id, idempotencyKey: unkKey });
    expect(unkReplay.body.publication.status).toBe("OUTCOME_UNKNOWN");
    expect(publishSpy).toHaveBeenCalledTimes(1);

    // New idempotencyKey against already-used approval -> 409
    const directRes = await agent
      .post("/api/v1/publications")
      .set("x-csrf-token", csrf)
      .send({ approvalId: app3.body.approval.id, idempotencyKey: `idem-new-${Date.now()}` });
    expect(directRes.status).toBe(409);

    // Live HTTP provider blocked when LINKEDIN_LIVE_PUBLISH_ENABLED=false -> 403 CAPABILITY_UNAVAILABLE
    const app4 = await agent
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: v2Id, confirmExactContent: true });
    const { app: liveGuardedApp } = makeTestApp({
      isLiveHttpProvider: true,
      publishTextPost: publishSpy,
    });
    const guardAgent = request.agent(liveGuardedApp);
    const guardLogin = await guardAgent.post("/api/v1/auth/login").send({
      email: `${testPrefix}-edge@example.com`,
      password: edgePassword,
    });
    expect(guardLogin.status).toBe(200);
    const guardCsrf = guardLogin.body.csrfToken as string;
    const guardRes = await guardAgent
      .post("/api/v1/publications")
      .set("x-csrf-token", guardCsrf)
      .send({ approvalId: app4.body.approval.id, idempotencyKey: `idem-guard-${Date.now()}` });
    expect(guardRes.status).toBe(403);
    expect(guardRes.body.error.code).toBe("CAPABILITY_UNAVAILABLE");
    expect(publishSpy).toHaveBeenCalledTimes(1);
  });

  it("supports draft listing, archiving, deletion, FAILED publish attempts, and idempotency conflicts", async () => {
    const { app } = makeTestApp();
    publishSpy.mockClear();

    const agent = request.agent(app);
    const reg = await agent.post("/api/v1/auth/register").send({
      email: `${testPrefix}-crud@example.com`,
      password: randomBytes(16).toString("hex"),
      displayName: "CRUD User",
    });
    const csrf = reg.body.csrfToken as string;

    const conn = await agent.post("/api/v1/linkedin/connect").set("x-csrf-token", csrf);
    const state = new URL(conn.body.authorizeUrl as string).searchParams.get("state")!;
    const cb = await agent
      .get("/api/v1/linkedin/oauth/callback")
      .query({ state, code: "code-crud" });
    const accountId = cb.body.account.id as string;

    // Create two drafts
    const d1 = await agent
      .post("/api/v1/drafts")
      .set("x-csrf-token", csrf)
      .send({ linkedAccountId: accountId, text: "Draft One", visibility: "PUBLIC" });
    const d1Id = d1.body.draft.id as string;

    const d2 = await agent
      .post("/api/v1/drafts")
      .set("x-csrf-token", csrf)
      .send({ linkedAccountId: accountId, text: "Draft Two", visibility: "CONNECTIONS" });
    const d2Id = d2.body.draft.id as string;
    const d2v1Id = d2.body.draft.currentVersionId as string;

    // List, get, and versions
    const listRes = await agent.get("/api/v1/drafts?status=ACTIVE&limit=10&offset=0");
    expect(listRes.status).toBe(200);
    expect(listRes.body.drafts).toHaveLength(2);

    const getRes = await agent.get(`/api/v1/drafts/${d1Id}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.draft.id).toBe(d1Id);

    const verRes = await agent.get(`/api/v1/drafts/${d1Id}/versions`);
    expect(verRes.status).toBe(200);
    expect(verRes.body.versions).toHaveLength(1);

    // Archive d1 -> editing archived draft fails 409 -> delete d1 succeeds 200
    const archRes = await agent
      .delete(`/api/v1/drafts/${d1Id}?archive=true`)
      .set("x-csrf-token", csrf);
    expect(archRes.status).toBe(200);
    expect(archRes.body.status).toBe("ARCHIVED");

    const editArch = await agent
      .patch(`/api/v1/drafts/${d1Id}`)
      .set("x-csrf-token", csrf)
      .send({ text: "Cannot edit archived", expectedVersionCount: 1 });
    expect(editArch.status).toBe(409);

    const delRes = await agent.delete(`/api/v1/drafts/${d1Id}`).set("x-csrf-token", csrf);
    expect(delRes.status).toBe(200);
    expect(delRes.body.status).toBe("DELETED");
    expect((await agent.get(`/api/v1/drafts/${d1Id}`)).status).toBe(404);

    // Approve d2 and simulate provider FAILED (400 validation)
    const appFail = await agent
      .post(`/api/v1/drafts/${d2Id}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: d2v1Id, confirmExactContent: true });
    nextOutcome = {
      kind: "FAILED",
      errorCategory: "PROVIDER_VALIDATION_FAILED",
      statusCode: 400,
      requestId: "li-fail-1",
      safeMessage: "Rejected by LinkedIn",
    };
    const failKey = `idem-fail-${Date.now()}`;
    const failPub = await agent
      .post("/api/v1/publications")
      .set("x-csrf-token", csrf)
      .send({ approvalId: appFail.body.approval.id, idempotencyKey: failKey });
    expect(failPub.status).toBe(200);
    expect(failPub.body.publication.status).toBe("FAILED");

    const getPub = await agent.get(`/api/v1/publications/${failPub.body.publication.id}`);
    expect(getPub.status).toBe(200);
    expect(getPub.body.publication.attempts).toHaveLength(1);

    // Deleting draft after publication is blocked (409)
    const delPublishedDraft = await agent
      .delete(`/api/v1/drafts/${d2Id}`)
      .set("x-csrf-token", csrf);
    expect(delPublishedDraft.status).toBe(409);

    // Reusing same idempotencyKey with different approvalId -> 409 IDEMPOTENCY_CONFLICT
    const appNew = await agent
      .post(`/api/v1/drafts/${d2Id}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: d2v1Id, confirmExactContent: true });
    const conflictRes = await agent
      .post("/api/v1/publications")
      .set("x-csrf-token", csrf)
      .send({ approvalId: appNew.body.approval.id, idempotencyKey: failKey });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe("CONFLICT");

    // Additional negative branches: 404 on unknown draft/approval/publication, 400 on unconfirmed approval
    const missingDraft = await agent.get("/api/v1/drafts/00000000-0000-4000-8000-000000000000");
    expect(missingDraft.status).toBe(404);
    const missingApproval = await agent.get(
      "/api/v1/approvals/00000000-0000-4000-8000-000000000000",
    );
    expect(missingApproval.status).toBe(404);
    const missingPub = await agent.get("/api/v1/publications/00000000-0000-4000-8000-000000000000");
    expect(missingPub.status).toBe(404);
    const unconfirmed = await agent
      .post(`/api/v1/drafts/${d2Id}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: d2v1Id, confirmExactContent: false });
    expect(unconfirmed.status).toBe(400);

    // Disconnected LinkedIn account blocks new publication (409)
    const discRes = await agent
      .delete(`/api/v1/linkedin/accounts/${accountId}`)
      .set("x-csrf-token", csrf);
    expect(discRes.status).toBe(200);
    const pubDisconnected = await agent
      .post("/api/v1/publications")
      .set("x-csrf-token", csrf)
      .send({ approvalId: appNew.body.approval.id, idempotencyKey: `idem-disc-${Date.now()}` });
    expect(pubDisconnected.status).toBe(409);
  });

  it("enforces concurrent single-publish guarantees, approval/credential expiry, scope loss, and crash recovery", async () => {
    const { app, publishingService, draftService } = makeTestApp();
    publishSpy.mockClear();

    const agent = request.agent(app);
    const pw = randomBytes(16).toString("hex");
    const reg = await agent.post("/api/v1/auth/register").send({
      email: `${testPrefix}-resilience@example.com`,
      password: pw,
      displayName: "Resilience User",
    });
    const csrf = reg.body.csrfToken as string;
    const userId = reg.body.user.id as string;

    const conn = await agent.post("/api/v1/linkedin/connect").set("x-csrf-token", csrf);
    const state = new URL(conn.body.authorizeUrl as string).searchParams.get("state")!;
    const cb = await agent
      .get("/api/v1/linkedin/oauth/callback")
      .query({ state, code: "code-resilience" });
    const accountId = cb.body.account.id as string;

    // 1. Concurrent publication requests with same idempotencyKey & different idempotencyKeys on same approval
    const draftRes = await agent.post("/api/v1/drafts").set("x-csrf-token", csrf).send({
      linkedAccountId: accountId,
      text: "Concurrency & crash test v1",
      visibility: "PUBLIC",
    });
    const draftId = draftRes.body.draft.id as string;
    const v1Id = draftRes.body.draft.currentVersionId as string;

    // Create a second version so we also exercise non-current version approval rejection + restore not found + preview versionId
    const editRes = await agent
      .patch(`/api/v1/drafts/${draftId}`)
      .set("x-csrf-token", csrf)
      .send({ text: "Concurrency & crash test v2", expectedVersionCount: 1 });
    const v2Id = editRes.body.draft.currentVersionId as string;

    expect(
      (
        await agent
          .post(`/api/v1/drafts/${draftId}/approvals`)
          .set("x-csrf-token", csrf)
          .send({ draftVersionId: v1Id, confirmExactContent: true })
      ).status,
    ).toBe(409);
    expect(
      (
        await agent
          .post(`/api/v1/drafts/${draftId}/restore`)
          .set("x-csrf-token", csrf)
          .send({ versionId: "00000000-0000-4000-8000-000000000000", expectedVersionCount: 2 })
      ).status,
    ).toBe(404);
    expect(
      (
        await agent
          .post(`/api/v1/drafts/${draftId}/preview`)
          .set("x-csrf-token", csrf)
          .send({ versionId: v1Id })
      ).status,
    ).toBe(200);
    expect(
      (
        await agent
          .post("/api/v1/drafts/00000000-0000-4000-8000-000000000000/preview")
          .set("x-csrf-token", csrf)
          .send({})
      ).status,
    ).toBe(404);

    // Concurrent same-idempotencyKey submissions -> at most one provider invocation
    nextOutcome = {
      kind: "PUBLISHED",
      providerPostId: "urn:li:share:conc-1",
      statusCode: 201,
      requestId: "li-conc-1",
    };
    const appConc1 = await agent
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: v2Id, confirmExactContent: true });
    const sameKey = `idem-conc-same-${Date.now()}`;
    const [r1, r2] = await Promise.all([
      agent
        .post("/api/v1/publications")
        .set("x-csrf-token", csrf)
        .send({ approvalId: appConc1.body.approval.id, idempotencyKey: sameKey }),
      agent
        .post("/api/v1/publications")
        .set("x-csrf-token", csrf)
        .send({ approvalId: appConc1.body.approval.id, idempotencyKey: sameKey }),
    ]);
    const sameStatuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(sameStatuses[0]).toBe(201);
    expect([201, 409]).toContain(sameStatuses[1]);
    expect(publishSpy).toHaveBeenCalledTimes(1);

    // Cannot revoke already-consumed approval -> 409
    expect(
      (
        await agent
          .post(`/api/v1/approvals/${appConc1.body.approval.id}/revoke`)
          .set("x-csrf-token", csrf)
      ).status,
    ).toBe(409);

    // Filter publications by status and linkedAccountId
    const filteredPubs = await agent.get(
      `/api/v1/publications?status=PUBLISHED&linkedAccountId=${accountId}&limit=10&offset=0`,
    );
    expect(filteredPubs.status).toBe(200);
    expect(filteredPubs.body.publications).toHaveLength(1);

    // Concurrent different-idempotencyKey submissions on same approval -> strictly one wins, one 409
    publishSpy.mockClear();
    const appConc2 = await agent
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: v2Id, confirmExactContent: true });
    const [dA, dB] = await Promise.all([
      agent
        .post("/api/v1/publications")
        .set("x-csrf-token", csrf)
        .send({
          approvalId: appConc2.body.approval.id,
          idempotencyKey: `idem-diff-a-${Date.now()}`,
        }),
      agent
        .post("/api/v1/publications")
        .set("x-csrf-token", csrf)
        .send({
          approvalId: appConc2.body.approval.id,
          idempotencyKey: `idem-diff-b-${Date.now()}`,
        }),
    ]);
    expect([dA.status, dB.status].sort((a, b) => a - b)).toEqual([201, 409]);
    expect(publishSpy).toHaveBeenCalledTimes(1);

    // 2. Approval expiration -> GET reports EXPIRED, revoke returns 409, publish returns 409
    publishSpy.mockClear();
    const appExp = await agent
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: v2Id, confirmExactContent: true });
    await db.prisma!.publicationApproval.update({
      where: { id: appExp.body.approval.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expGet = await agent.get(`/api/v1/approvals/${appExp.body.approval.id}`);
    expect(expGet.body.approval.status).toBe("EXPIRED");
    expect(
      (
        await agent
          .post(`/api/v1/drafts/${draftId}/approvals`)
          .set("x-csrf-token", csrf)
          .send({ draftVersionId: v2Id, confirmExactContent: true })
      ).status,
    ).toBe(201);
    const expPub = await agent
      .post("/api/v1/publications")
      .set("x-csrf-token", csrf)
      .send({ approvalId: appExp.body.approval.id, idempotencyKey: `idem-exp-${Date.now()}` });
    expect(expPub.status).toBe(409);
    expect(publishSpy).not.toHaveBeenCalled();

    // 3. Crash recovery: stale PUBLISHING row transitions safely to OUTCOME_UNKNOWN without re-publishing
    const appCrash = await agent
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: v2Id, confirmExactContent: true });
    const crashIdemKey = `idem-crash-${Date.now()}`;
    const staleDate = new Date(Date.now() - 120_000);
    const crashedPub = await db.prisma!.publication.create({
      data: {
        ownerUserId: userId,
        linkedAccountId: accountId,
        draftId,
        draftVersionId: v2Id,
        approvalId: appCrash.body.approval.id,
        status: "PUBLISHING",
        provider: "linkedin",
        approvedText: "Concurrency & crash test v2",
        visibility: "PUBLIC",
        contentHash: editRes.body.draft.currentVersion.contentHash,
        idempotencyKey: crashIdemKey,
        createdAt: staleDate,
      },
    });
    await db.prisma!.publicationAttempt.create({
      data: {
        publicationId: crashedPub.id,
        attemptNumber: 1,
        status: "STARTED",
        startedAt: staleDate,
      },
    });
    await db.prisma!.idempotencyRecord.create({
      data: {
        ownerUserId: userId,
        idempotencyKey: crashIdemKey,
        requestFingerprint: "a".repeat(64),
        publicationId: crashedPub.id,
        status: "PUBLISHING",
      },
    });
    await db.prisma!.publicationApproval.update({
      where: { id: appCrash.body.approval.id },
      data: { status: "CONSUMED", consumedAt: staleDate },
    });

    const reconciledCount = await publishingService.reconcileStalePublishing();
    expect(reconciledCount).toBe(1);
    const postCrashGet = await agent.get(`/api/v1/publications/${crashedPub.id}`);
    expect(postCrashGet.status).toBe(200);
    expect(postCrashGet.body.publication.status).toBe("OUTCOME_UNKNOWN");
    expect(postCrashGet.body.publication.attempts[0].status).toBe("OUTCOME_UNKNOWN");
    expect(publishSpy).not.toHaveBeenCalled();

    // 4. Unexpected provider exception -> recorded cleanly as OUTCOME_UNKNOWN
    const appThrow = await agent
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: v2Id, confirmExactContent: true });
    const { app: throwingApp } = makeTestApp({
      isLiveHttpProvider: false,
      publishTextPost: async () => {
        throw new Error("Socket hang up");
      },
    });
    const throwAgent = request.agent(throwingApp);
    const throwLogin = await throwAgent.post("/api/v1/auth/login").send({
      email: `${testPrefix}-resilience@example.com`,
      password: pw,
    });
    const throwRes = await throwAgent
      .post("/api/v1/publications")
      .set("x-csrf-token", throwLogin.body.csrfToken)
      .send({ approvalId: appThrow.body.approval.id, idempotencyKey: `idem-throw-${Date.now()}` });
    expect(throwRes.status).toBe(200);
    expect(throwRes.body.publication.status).toBe("OUTCOME_UNKNOWN");

    // 4b. Vault decryption failure -> 500 INTERNAL_ERROR and cleanly marks FAILED (never stuck in PUBLISHING)
    const appDecryptFail = await agent
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: v2Id, confirmExactContent: true });
    const { app: badKeyApp } = makeTestApp(mockPubProvider, {
      CREDENTIAL_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    });
    const badKeyAgent = request.agent(badKeyApp);
    const badKeyLogin = await badKeyAgent.post("/api/v1/auth/login").send({
      email: `${testPrefix}-resilience@example.com`,
      password: pw,
    });
    const badKeyIdem = `idem-badkey-${Date.now()}`;
    const badKeyRes = await badKeyAgent
      .post("/api/v1/publications")
      .set("x-csrf-token", badKeyLogin.body.csrfToken)
      .send({ approvalId: appDecryptFail.body.approval.id, idempotencyKey: badKeyIdem });
    expect(badKeyRes.status).toBe(500);
    const failedPubRow = await db.prisma!.publication.findFirst({
      where: { ownerUserId: userId, idempotencyKey: badKeyIdem },
      include: { attempts: true },
    });
    expect(failedPubRow?.status).toBe("FAILED");
    expect(failedPubRow?.attempts[0]?.status).toBe("FAILED");

    // 5. NODE_ENV=test blocks live HTTP provider EVEN if LINKEDIN_LIVE_PUBLISH_ENABLED=true
    const appLiveFlag = await agent
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: v2Id, confirmExactContent: true });
    const { app: testEnvLiveApp } = makeTestApp(
      { isLiveHttpProvider: true, publishTextPost: publishSpy },
      { LINKEDIN_LIVE_PUBLISH_ENABLED: "true" },
    );
    const testEnvAgent = request.agent(testEnvLiveApp);
    const testEnvLogin = await testEnvAgent.post("/api/v1/auth/login").send({
      email: `${testPrefix}-resilience@example.com`,
      password: pw,
    });
    const blockedInTest = await testEnvAgent
      .post("/api/v1/publications")
      .set("x-csrf-token", testEnvLogin.body.csrfToken)
      .send({
        approvalId: appLiveFlag.body.approval.id,
        idempotencyKey: `idem-live-test-${Date.now()}`,
      });
    expect(blockedInTest.status).toBe(403);
    expect(blockedInTest.body.error.code).toBe("CAPABILITY_UNAVAILABLE");

    // 6. Missing w_member_social scope -> 403 INSUFFICIENT_SCOPE on approval and publish
    await db.prisma!.linkedAccount.update({
      where: { id: accountId },
      data: { grantedScopes: ["openid", "profile"] },
    });
    const scopeAppRes = await agent
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: v2Id, confirmExactContent: true });
    expect(scopeAppRes.status).toBe(409);
    expect(scopeAppRes.body.error.code).toBe("INSUFFICIENT_SCOPE");
    expect(
      (
        await agent
          .post("/api/v1/publications")
          .set("x-csrf-token", csrf)
          .send({
            approvalId: appLiveFlag.body.approval.id,
            idempotencyKey: `idem-scope-${Date.now()}`,
          })
      ).status,
    ).toBe(403);

    // Restore scope, then test credential expiration -> 401 TOKEN_EXPIRED & REAUTHORIZATION_REQUIRED persisted
    await db.prisma!.linkedAccount.update({
      where: { id: accountId },
      data: {
        grantedScopes: ["openid", "profile", "email", "w_member_social"],
        tokenExpiresAt: new Date(Date.now() - 5000),
      },
    });
    expect(
      (
        await agent
          .post(`/api/v1/drafts/${draftId}/approvals`)
          .set("x-csrf-token", csrf)
          .send({ draftVersionId: v2Id, confirmExactContent: true })
      ).status,
    ).toBe(409);
    const expiredPubRes = await agent
      .post("/api/v1/publications")
      .set("x-csrf-token", csrf)
      .send({
        approvalId: appLiveFlag.body.approval.id,
        idempotencyKey: `idem-tokexp-${Date.now()}`,
      });
    expect(expiredPubRes.status).toBe(401);
    expect(expiredPubRes.body.error.code).toBe("TOKEN_EXPIRED");
    const updatedAcct = await db.prisma!.linkedAccount.findUnique({ where: { id: accountId } });
    expect(updatedAcct?.status).toBe("REAUTHORIZATION_REQUIRED");

    // 7. Archived draft & empty draft approval rejections
    await db.prisma!.linkedAccount.update({
      where: { id: accountId },
      data: { status: "CONNECTED", tokenExpiresAt: new Date(Date.now() + 600_000) },
    });
    const emptyDraft = await agent
      .post("/api/v1/drafts")
      .set("x-csrf-token", csrf)
      .send({ linkedAccountId: accountId, text: "   ", visibility: "PUBLIC" });
    expect(
      (
        await agent
          .post(`/api/v1/drafts/${emptyDraft.body.draft.id}/approvals`)
          .set("x-csrf-token", csrf)
          .send({
            draftVersionId: emptyDraft.body.draft.currentVersionId,
            confirmExactContent: true,
          })
      ).status,
    ).toBe(400);

    await agent
      .delete(`/api/v1/drafts/${emptyDraft.body.draft.id}?archive=true`)
      .set("x-csrf-token", csrf);
    expect(
      (
        await agent
          .post(`/api/v1/drafts/${emptyDraft.body.draft.id}/approvals`)
          .set("x-csrf-token", csrf)
          .send({
            draftVersionId: emptyDraft.body.draft.currentVersionId,
            confirmExactContent: true,
          })
      ).status,
    ).toBe(409);

    // 8. Additional draft/approval edge branches (archived list, 404s, valid restore, disconnected approval, expired revoke 409)
    const archList = await agent.get("/api/v1/drafts?status=ARCHIVED");
    expect(archList.status).toBe(200);
    expect(archList.body.drafts.length).toBeGreaterThanOrEqual(1);

    expect(
      (await agent.get("/api/v1/drafts/00000000-0000-4000-8000-000000000000/versions")).status,
    ).toBe(404);
    expect(
      (
        await agent
          .patch("/api/v1/drafts/00000000-0000-4000-8000-000000000000")
          .set("x-csrf-token", csrf)
          .send({ text: "x", expectedVersionCount: 1 })
      ).status,
    ).toBe(404);
    expect(
      (
        await agent
          .delete("/api/v1/drafts/00000000-0000-4000-8000-000000000000")
          .set("x-csrf-token", csrf)
      ).status,
    ).toBe(404);
    expect(
      (
        await agent.patch(`/api/v1/drafts/${draftId}`).set("x-csrf-token", csrf).send({
          linkedAccountId: "00000000-0000-4000-8000-000000000000",
          expectedVersionCount: 2,
        })
      ).status,
    ).toBe(404);

    // Valid restore back to v1 -> creates v3 & verify draftService.getVersion
    const fetchedV1 = await draftService.getVersion(userId, draftId, v1Id);
    expect(fetchedV1.versionNumber).toBe(1);
    await expect(
      draftService.getVersion(userId, draftId, "00000000-0000-4000-8000-000000000000"),
    ).rejects.toThrow(/not found/i);

    const restored = await agent
      .post(`/api/v1/drafts/${draftId}/restore`)
      .set("x-csrf-token", csrf)
      .send({ versionId: v1Id, expectedVersionCount: 2 });
    expect(restored.status).toBe(200);
    expect(restored.body.draft.versionCount).toBe(3);

    const expApprovalForRevoke = await agent
      .post(`/api/v1/drafts/${draftId}/approvals`)
      .set("x-csrf-token", csrf)
      .send({ draftVersionId: restored.body.draft.currentVersionId, confirmExactContent: true });
    await db.prisma!.publicationApproval.update({
      where: { id: expApprovalForRevoke.body.approval.id },
      data: { status: "EXPIRED" },
    });
    expect(
      (
        await agent
          .post(`/api/v1/approvals/${expApprovalForRevoke.body.approval.id}/revoke`)
          .set("x-csrf-token", csrf)
      ).status,
    ).toBe(409);

    // Disconnected account during createApproval -> 409 INVALID_STATE
    await db.prisma!.linkedAccount.update({
      where: { id: accountId },
      data: { status: "DISCONNECTED" },
    });
    expect(
      (
        await agent
          .post(`/api/v1/drafts/${draftId}/approvals`)
          .set("x-csrf-token", csrf)
          .send({ draftVersionId: restored.body.draft.currentVersionId, confirmExactContent: true })
      ).status,
    ).toBe(409);

    // Additional query/route branches: GET /api/v1/auth/me without ?refreshCsrf=1, drafts pagination, version route, visibility patch, and reconcile no-op
    const meRes = await agent.get("/api/v1/auth/me");
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toContain("resilience");
    const verRouteRes = await agent.get(`/api/v1/drafts/${draftId}/versions/${v1Id}`);
    expect(verRouteRes.status).toBe(200);
    expect(verRouteRes.body.version.versionNumber).toBe(1);
    const visPatch = await agent
      .patch(`/api/v1/drafts/${draftId}`)
      .set("x-csrf-token", csrf)
      .send({ visibility: "CONNECTIONS", linkedAccountId: accountId, expectedVersionCount: 3 });
    expect(visPatch.status).toBe(200);
    expect(visPatch.body.draft.currentVersion.visibility).toBe("CONNECTIONS");
    const pageDrafts = await agent.get("/api/v1/drafts?limit=5&offset=0");
    expect(pageDrafts.status).toBe(200);
    expect(await publishingService.reconcileStalePublishing()).toBe(0);
  });
});
