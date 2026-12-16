import { createHash, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import dotenv from "dotenv";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { parseEnv } from "../../src/config/env.js";
import { createDatabaseClient, type DatabaseClient } from "../../src/infrastructure/database.js";
import { createLogger } from "../../src/infrastructure/logger.js";
import { createAuditService } from "../../src/modules/audit/audit.service.js";
import { createEmailDeliveryAdapter } from "../../src/modules/auth/emailAdapter.js";
import type { LinkedInProviderAdapter } from "../../src/modules/linkedin/linkedinProvider.js";
import type {
  LinkedInPublishingProvider,
  ProviderPublishOutcome,
} from "../../src/modules/linkedin/linkedinPublishingProvider.js";
import {
  createLiveMediaProvider,
  createMediaService,
  type LinkedInMediaProvider,
} from "../../src/modules/media/media.service.js";
import { createSchedulingService } from "../../src/modules/scheduling/scheduling.service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

const testDbUrl = process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"];

describe.skipIf(!testDbUrl)(
  "Phase 6 Persistent Scheduling & Media Pipeline (Live PostgreSQL + Mocked Providers)",
  () => {
    let db: DatabaseClient;
    let baseUrl = "";
    let closeServer: () => Promise<void>;
    const testPrefix = `p6-${Date.now()}`;

    const mockOAuthProvider: LinkedInProviderAdapter = {
      buildAuthorizationUrl: (p) =>
        `https://www.linkedin.com/oauth/v2/authorization?state=${p.state}`,
      exchangeAuthorizationCode: async (p) => ({
        access_token: `mock-p6-li-token-${p.code}`,
        expires_in: 5_184_000,
        scope: "openid profile email w_member_social",
      }),
      fetchUserInfo: async (accessToken) => ({
        sub: `sub-${testPrefix}-${accessToken}`,
        name: "Phase 6 Member",
        email: "p6@example.com",
      }),
    };

    let nextOutcome: ProviderPublishOutcome = {
      kind: "PUBLISHED",
      providerPostId: "urn:li:share:phase6-1",
      statusCode: 201,
      requestId: "li-p6-req-1",
    };

    const publishSpy = vi.fn(async () => nextOutcome);
    const mockPubProvider: LinkedInPublishingProvider = {
      isLiveHttpProvider: false,
      publishTextPost: publishSpy,
    };

    let mediaCounter = 0;
    const mockMediaProvider: LinkedInMediaProvider = {
      isLiveHttpProvider: false,
      initializeUpload: async (input) => {
        mediaCounter += 1;
        const kind = input.mediaType.toLowerCase();
        return {
          uploadUrl: `https://mock-linkedin-upload.example/upload/${mediaCounter}`,
          assetUrn: `urn:li:${kind}:mock-${mediaCounter}`,
        };
      },
    };

    let appInstance: ReturnType<typeof createApp>;
    const sharedSessionSecret = randomBytes(32).toString("hex");
    const sharedJwtSecret = randomBytes(32).toString("hex");
    const sharedEncryptionKey =
      process.env["CREDENTIAL_ENCRYPTION_KEY"] ?? Buffer.alloc(32, 42).toString("base64");

    function baseEnv() {
      return parseEnv({
        NODE_ENV: "test",
        TEST_DATABASE_URL: testDbUrl,
        SESSION_SECRET: sharedSessionSecret,
        JWT_SIGNING_SECRET: sharedJwtSecret,
        CREDENTIAL_ENCRYPTION_KEY: sharedEncryptionKey,
        LINKEDIN_CLIENT_ID: "cid",
        LINKEDIN_CLIENT_SECRET: "csec",
        LINKEDIN_LIVE_PUBLISH_ENABLED: "false",
        MCP_ENABLED: "true",
        MCP_REQUIRE_AUTH: "true",
        MCP_ALLOWED_HOSTS: "127.0.0.1,localhost",
        AUTH_ISSUER_URL: "http://127.0.0.1:3000",
        MCP_RESOURCE_URL: "http://127.0.0.1:3000/mcp",
      });
    }

    async function mintMcpToken(
      agent: ReturnType<typeof request.agent>,
      csrf: string,
      clientId: string,
      redirectUri: string,
      scope: string,
    ): Promise<string> {
      const verifier = randomBytes(32).toString("base64url");
      const challenge = createHash("sha256").update(verifier, "ascii").digest("base64url");
      const authRes = await agent.post("/oauth/authorize").set("x-csrf-token", csrf).send({
        client_id: clientId,
        redirect_uri: redirectUri,
        resource: "http://127.0.0.1:3000/mcp",
        scope,
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      expect(authRes.status).toBe(200);
      const tokenRes = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "authorization_code",
        code: authRes.body.code,
        client_id: clientId,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        resource: "http://127.0.0.1:3000/mcp",
      });
      expect(tokenRes.status).toBe(200);
      return tokenRes.body.access_token as string;
    }

    async function connectMcp(accessToken: string): Promise<Client> {
      const client = new Client({ name: "phase6-test-client", version: "0.6.0" });
      const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${accessToken}` } },
      });
      await client.connect(transport);
      return client;
    }

    beforeAll(async () => {
      db = createDatabaseClient(testDbUrl);
      appInstance = createApp({
        config: baseEnv(),
        logger: createLogger({ level: "silent", nodeEnv: "test" }),
        db,
        linkedInProvider: mockOAuthProvider,
        linkedInPublishingProvider: mockPubProvider,
        linkedInMediaProvider: mockMediaProvider,
      });

      const server = await new Promise<ReturnType<typeof appInstance.app.listen>>((resolve) => {
        const s = appInstance.app.listen(0, "127.0.0.1", () => resolve(s));
      });
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      closeServer = async () => {
        await new Promise<void>((resolve) => server.close(() => resolve()));
        await appInstance.mcpRuntime.close();
      };
    });

    afterAll(async () => {
      if (closeServer) await closeServer();
      if (db.prisma) {
        const users = await db.prisma.user.findMany({
          where: { email: { startsWith: testPrefix } },
          select: { id: true },
        });
        const userIds = users.map((u) => u.id);
        if (userIds.length > 0) {
          await db.prisma.scheduledPublication.deleteMany({
            where: { ownerUserId: { in: userIds } },
          });
          await db.prisma.mediaAsset.deleteMany({
            where: { ownerUserId: { in: userIds } },
          });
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
        await db.prisma.oAuthClient.deleteMany({
          where: { clientName: { startsWith: testPrefix } },
        });
      }
      await db.disconnect();
    });

    it("supports scheduling, rescheduling, cancellation, draft-edit auto-cancel, durable execution, and concurrency", async () => {
      publishSpy.mockClear();

      const agentA = request.agent(appInstance.app);
      const regA = await agentA.post("/api/v1/auth/register").send({
        email: `${testPrefix}-sched-a@example.com`,
        password: randomBytes(16).toString("hex"),
        displayName: "Sched User A",
      });
      const csrfA = regA.body.csrfToken as string;

      const connA = await agentA.post("/api/v1/linkedin/connect").set("x-csrf-token", csrfA);
      const stateA = new URL(connA.body.authorizeUrl as string).searchParams.get("state")!;
      const cbA = await agentA
        .get("/api/v1/linkedin/oauth/callback")
        .query({ state: stateA, code: "sched-code-a" });
      const accountIdA = cbA.body.account.id as string;

      // Setup User B for tenant isolation
      const agentB = request.agent(appInstance.app);
      const regB = await agentB.post("/api/v1/auth/register").send({
        email: `${testPrefix}-sched-b@example.com`,
        password: randomBytes(16).toString("hex"),
        displayName: "Sched User B",
      });
      const csrfB = regB.body.csrfToken as string;

      // Create draft + approval A1
      const draftRes = await agentA.post("/api/v1/drafts").set("x-csrf-token", csrfA).send({
        linkedAccountId: accountIdA,
        text: "Scheduled launch announcement",
        visibility: "PUBLIC",
      });
      const draftId = draftRes.body.draft.id as string;

      const future1 = new Date(Date.now() + 60 * 60_000).toISOString();
      const future2 = new Date(Date.now() + 2 * 60 * 60_000).toISOString();
      const past = new Date(Date.now() - 60_000).toISOString();

      // Immediate approval (no intendedScheduledForUtc) is REJECTED for scheduling
      const immAppRes = await agentA
        .post(`/api/v1/drafts/${draftId}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({ draftVersionId: draftRes.body.draft.currentVersionId, confirmExactContent: true });
      expect(immAppRes.status).toBe(201);
      const immSchedAttempt = await agentA
        .post("/api/v1/schedules")
        .set("x-csrf-token", csrfA)
        .send({
          approvalId: immAppRes.body.approval.id,
          scheduledForUtc: future1,
          timezone: "Asia/Kolkata",
        });
      expect(immSchedAttempt.status).toBe(409);

      // Durable scheduling approval bound to exact execution window
      const appRes1 = await agentA
        .post(`/api/v1/drafts/${draftId}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({
          draftVersionId: draftRes.body.draft.currentVersionId,
          confirmExactContent: true,
          intendedScheduledForUtc: future1,
          intendedTimezone: "Asia/Kolkata",
        });
      expect(appRes1.status).toBe(201);
      const approvalId1 = appRes1.body.approval.id as string;

      // Scheduling with mismatched timestamp against bound approval fails with 409
      const mismatchTime = await agentA.post("/api/v1/schedules").set("x-csrf-token", csrfA).send({
        approvalId: approvalId1,
        scheduledForUtc: future2,
        timezone: "Asia/Kolkata",
      });
      expect(mismatchTime.status).toBe(409);

      // Reject invalid IANA timezone & past date
      const badTz = await agentA
        .post("/api/v1/schedules")
        .set("x-csrf-token", csrfA)
        .send({ approvalId: approvalId1, scheduledForUtc: future1, timezone: "Mars/Olympus_Mons" });
      expect(badTz.status).toBe(400);

      const pastRes = await agentA
        .post("/api/v1/schedules")
        .set("x-csrf-token", csrfA)
        .send({ approvalId: approvalId1, scheduledForUtc: past, timezone: "UTC" });
      expect(pastRes.status).toBe(400);

      // Cross-tenant schedule attempt fails with 404
      const crossSched = await agentB
        .post("/api/v1/schedules")
        .set("x-csrf-token", csrfB)
        .send({ approvalId: approvalId1, scheduledForUtc: future1, timezone: "Asia/Kolkata" });
      expect(crossSched.status).toBe(404);

      // Schedule post validly
      const schedRes = await agentA
        .post("/api/v1/schedules")
        .set("x-csrf-token", csrfA)
        .send({ approvalId: approvalId1, scheduledForUtc: future1, timezone: "Asia/Kolkata" });
      expect(schedRes.status).toBe(201);
      expect(schedRes.body.schedule.status).toBe("SCHEDULED");
      const scheduleId1 = schedRes.body.schedule.id as string;

      // Fresh human approval required for rescheduling
      const reschedApp = await agentA
        .post(`/api/v1/drafts/${draftId}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({
          draftVersionId: draftRes.body.draft.currentVersionId,
          confirmExactContent: true,
          intendedScheduledForUtc: future2,
          intendedTimezone: "America/New_York",
        });
      expect(reschedApp.status).toBe(201);
      const reschedApprovalId = reschedApp.body.approval.id as string;

      // Reusing old approvalId on reschedule is rejected (409)
      const reuseOldResched = await agentA
        .patch(`/api/v1/schedules/${scheduleId1}`)
        .set("x-csrf-token", csrfA)
        .send({
          approvalId: approvalId1,
          scheduledForUtc: future2,
          timezone: "America/New_York",
        });
      expect(reuseOldResched.status).toBe(409);

      // Reschedule validation failures + cross-tenant + valid reschedule with fresh approval
      const badReschedTz = await agentA
        .patch(`/api/v1/schedules/${scheduleId1}`)
        .set("x-csrf-token", csrfA)
        .send({
          approvalId: reschedApprovalId,
          scheduledForUtc: future2,
          timezone: "Invalid/Zone",
        });
      expect(badReschedTz.status).toBe(400);

      const badReschedPast = await agentA
        .patch(`/api/v1/schedules/${scheduleId1}`)
        .set("x-csrf-token", csrfA)
        .send({ approvalId: reschedApprovalId, scheduledForUtc: past, timezone: "UTC" });
      expect(badReschedPast.status).toBe(400);

      const crossResched = await agentB
        .patch(`/api/v1/schedules/${scheduleId1}`)
        .set("x-csrf-token", csrfB)
        .send({ approvalId: reschedApprovalId, scheduledForUtc: future2, timezone: "UTC" });
      expect(crossResched.status).toBe(404);

      const reschedOk = await agentA
        .patch(`/api/v1/schedules/${scheduleId1}`)
        .set("x-csrf-token", csrfA)
        .send({
          approvalId: reschedApprovalId,
          scheduledForUtc: future2,
          timezone: "America/New_York",
        });
      expect(reschedOk.status).toBe(200);
      expect(reschedOk.body.schedule.timezone).toBe("America/New_York");

      // Prior approval was automatically revoked upon rescheduling
      const oldAppCheck = await agentA.get(`/api/v1/approvals/${approvalId1}`);
      expect(oldAppCheck.body.approval.status).toBe("REVOKED");

      // Calendar query with from/to range
      const calRes = await agentA.get("/api/v1/schedules/calendar").query({
        from: new Date(Date.now() - 10_000).toISOString(),
        to: new Date(Date.now() + 4 * 60 * 60_000).toISOString(),
      });
      expect(calRes.status).toBe(200);
      expect(calRes.body.schedules).toHaveLength(1);

      // Editing the draft auto-cancels active SCHEDULED jobs!
      const editDraft = await agentA
        .patch(`/api/v1/drafts/${draftId}`)
        .set("x-csrf-token", csrfA)
        .send({ text: "Edited text supersedes schedule", expectedVersionCount: 1 });
      expect(editDraft.status).toBe(200);

      const calAfterEdit = await agentA.get("/api/v1/schedules/calendar");
      expect(calAfterEdit.body.schedules[0].status).toBe("CANCELLED");

      // Attempting to reschedule or cancel an already-cancelled entry -> 409 INVALID_STATE
      const reschedCancelled = await agentA
        .patch(`/api/v1/schedules/${scheduleId1}`)
        .set("x-csrf-token", csrfA)
        .send({ approvalId: reschedApprovalId, scheduledForUtc: future2, timezone: "UTC" });
      expect(reschedCancelled.status).toBe(409);

      const cancelAgain = await agentA
        .post(`/api/v1/schedules/${scheduleId1}/cancel`)
        .set("x-csrf-token", csrfA);
      expect(cancelAgain.status).toBe(409);

      // Scheduling against superseded approval -> 409 INVALID_STATE
      const schedStale = await agentA
        .post("/api/v1/schedules")
        .set("x-csrf-token", csrfA)
        .send({ approvalId: approvalId1, scheduledForUtc: future1, timezone: "UTC" });
      expect(schedStale.status).toBe(409);

      // Fresh approval + schedule -> cancel explicitly via API + cross-tenant cancel 404
      const appRes2 = await agentA
        .post(`/api/v1/drafts/${draftId}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({
          draftVersionId: editDraft.body.draft.currentVersionId,
          confirmExactContent: true,
          intendedScheduledForUtc: future1,
          intendedTimezone: "UTC",
        });
      const schedRes2 = await agentA
        .post("/api/v1/schedules")
        .set("x-csrf-token", csrfA)
        .send({ approvalId: appRes2.body.approval.id, scheduledForUtc: future1, timezone: "UTC" });
      expect(schedRes2.status).toBe(201);

      const crossCancel = await agentB
        .post(`/api/v1/schedules/${schedRes2.body.schedule.id}/cancel`)
        .set("x-csrf-token", csrfB);
      expect(crossCancel.status).toBe(404);

      const cancelOk = await agentA
        .post(`/api/v1/schedules/${schedRes2.body.schedule.id}/cancel`)
        .set("x-csrf-token", csrfA);
      expect(cancelOk.status).toBe(200);
      expect(cancelOk.body.schedule.status).toBe("CANCELLED");

      // Fresh approval + schedule -> durable worker concurrent due execution -> single publish!
      const appRes3 = await agentA
        .post(`/api/v1/drafts/${draftId}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({
          draftVersionId: editDraft.body.draft.currentVersionId,
          confirmExactContent: true,
          intendedScheduledForUtc: future1,
          intendedTimezone: "UTC",
        });
      const schedRes3 = await agentA
        .post("/api/v1/schedules")
        .set("x-csrf-token", csrfA)
        .send({ approvalId: appRes3.body.approval.id, scheduledForUtc: future1, timezone: "UTC" });
      const schedId3 = schedRes3.body.schedule.id as string;

      const afterDue = new Date(Date.now() + 90 * 60_000);
      const [c1, c2] = await Promise.all([
        appInstance.schedulingService.processDueSchedules(afterDue),
        appInstance.schedulingService.processDueSchedules(afterDue),
      ]);
      expect(c1 + c2).toBe(1);
      expect(publishSpy).toHaveBeenCalledTimes(1);

      const calCompleted = await agentA.get("/api/v1/schedules/calendar");
      const completedItem = calCompleted.body.schedules.find(
        (s: { id: string }) => s.id === schedId3,
      );
      expect(completedItem.status).toBe("COMPLETED");
      expect(completedItem.publicationId).toBeTruthy();
      expect(calCompleted.body.publishedCount).toBe(1);

      // Failed execution path when provider fails
      const draftFail = await agentA
        .post("/api/v1/drafts")
        .set("x-csrf-token", csrfA)
        .send({ linkedAccountId: accountIdA, text: "Scheduled fail test", visibility: "PUBLIC" });
      const appFail = await agentA
        .post(`/api/v1/drafts/${draftFail.body.draft.id}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({
          draftVersionId: draftFail.body.draft.currentVersionId,
          confirmExactContent: true,
          intendedScheduledForUtc: future1,
          intendedTimezone: "UTC",
        });
      const schedFail = await agentA
        .post("/api/v1/schedules")
        .set("x-csrf-token", csrfA)
        .send({ approvalId: appFail.body.approval.id, scheduledForUtc: future1, timezone: "UTC" });

      nextOutcome = {
        kind: "FAILED",
        errorCategory: "PROVIDER_UNAVAILABLE",
        statusCode: 500,
        requestId: null,
        safeMessage: "Upstream 500",
      };
      await appInstance.schedulingService.processDueSchedules(afterDue);
      nextOutcome = {
        kind: "PUBLISHED",
        providerPostId: "urn:li:share:phase6-1",
        statusCode: 201,
        requestId: "li-p6-req-1",
      };

      const calFailed = await agentA.get("/api/v1/schedules/calendar");
      const failedItem = calFailed.body.schedules.find(
        (s: { id: string }) => s.id === schedFail.body.schedule.id,
      );
      expect(failedItem.status).toBe("FAILED");
      expect(failedItem.lastErrorMessage).toBe("Upstream 500");

      // Exception catch branch in processDueSchedules when provider rejects
      const draftErr = await agentA
        .post("/api/v1/drafts")
        .set("x-csrf-token", csrfA)
        .send({ linkedAccountId: accountIdA, text: "Throw branch check", visibility: "PUBLIC" });
      const appErr = await agentA
        .post(`/api/v1/drafts/${draftErr.body.draft.id}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({
          draftVersionId: draftErr.body.draft.currentVersionId,
          confirmExactContent: true,
          intendedScheduledForUtc: future1,
          intendedTimezone: "UTC",
        });
      const schedErr = await agentA
        .post("/api/v1/schedules")
        .set("x-csrf-token", csrfA)
        .send({ approvalId: appErr.body.approval.id, scheduledForUtc: future1, timezone: "UTC" });
      publishSpy.mockRejectedValueOnce(new Error("Simulated execution failure"));
      await appInstance.schedulingService.processDueSchedules(afterDue);
      const calErr = await agentA.get("/api/v1/schedules/calendar");
      const errItem = calErr.body.schedules.find(
        (s: { id: string }) => s.id === schedErr.body.schedule.id,
      );
      expect(errItem.status).toBe("FAILED");
      expect(errItem.lastErrorMessage).toContain("Unexpected error during provider transmission");

      // Exception catch branch + lease crash recovery + disconnect auto-cancellation
      const draftThrow = await agentA.post("/api/v1/drafts").set("x-csrf-token", csrfA).send({
        linkedAccountId: accountIdA,
        text: "Orchestrator throw check",
        visibility: "PUBLIC",
      });
      const appThrow = await agentA
        .post(`/api/v1/drafts/${draftThrow.body.draft.id}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({
          draftVersionId: draftThrow.body.draft.currentVersionId,
          confirmExactContent: true,
          intendedScheduledForUtc: future1,
          intendedTimezone: "UTC",
        });
      const schedThrow = await agentA
        .post("/api/v1/schedules")
        .set("x-csrf-token", csrfA)
        .send({ approvalId: appThrow.body.approval.id, scheduledForUtc: future1, timezone: "UTC" });
      vi.spyOn(appInstance.publishingService, "publishApprovedDraft").mockRejectedValueOnce(
        new Error("Simulated orchestrator crash"),
      );
      await appInstance.schedulingService.processDueSchedules(afterDue);
      const calThrow = await agentA.get("/api/v1/schedules/calendar");
      const throwItem = calThrow.body.schedules.find(
        (s: { id: string }) => s.id === schedThrow.body.schedule.id,
      );
      expect(throwItem.status).toBe("FAILED");
      expect(throwItem.lastErrorMessage).toContain("Simulated orchestrator crash");

      // Stale lease reconciliation recovers crashed PROCESSING job
      const appLease = await agentA
        .post(`/api/v1/drafts/${draftThrow.body.draft.id}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({
          draftVersionId: draftThrow.body.draft.currentVersionId,
          confirmExactContent: true,
          intendedScheduledForUtc: future2,
          intendedTimezone: "UTC",
        });
      const schedLease = await agentA
        .post("/api/v1/schedules")
        .set("x-csrf-token", csrfA)
        .send({ approvalId: appLease.body.approval.id, scheduledForUtc: future2, timezone: "UTC" });
      await db.prisma!.scheduledPublication.update({
        where: { id: schedLease.body.schedule.id },
        data: { status: "PROCESSING", leaseExpiresAt: new Date(Date.now() - 10_000) },
      });
      const recovered = await appInstance.schedulingService.reconcileStaleSchedules();
      expect(recovered).toBeGreaterThanOrEqual(1);

      // Disconnecting LinkedIn account auto-cancels pending SCHEDULED items
      const appDisconn = await agentA
        .post(`/api/v1/drafts/${draftThrow.body.draft.id}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({
          draftVersionId: draftThrow.body.draft.currentVersionId,
          confirmExactContent: true,
          intendedScheduledForUtc: future2,
          intendedTimezone: "UTC",
        });
      const schedDisconn = await agentA.post("/api/v1/schedules").set("x-csrf-token", csrfA).send({
        approvalId: appDisconn.body.approval.id,
        scheduledForUtc: future2,
        timezone: "UTC",
      });
      const disconnRes = await agentA
        .delete(`/api/v1/linkedin/accounts/${accountIdA}`)
        .set("x-csrf-token", csrfA);
      expect(disconnRes.status).toBe(200);
      const calAfterDisconn = await agentA.get("/api/v1/schedules/calendar");
      const disconnItem = calAfterDisconn.body.schedules.find(
        (s: { id: string }) => s.id === schedDisconn.body.schedule.id,
      );
      expect(disconnItem.status).toBe("CANCELLED");
    });

    it("supports mocked media upload pipeline, blocks live media in test mode, and exposes Phase 6 MCP tools", async () => {
      const agentA = request.agent(appInstance.app);
      const regA = await agentA.post("/api/v1/auth/register").send({
        email: `${testPrefix}-media-a@example.com`,
        password: randomBytes(16).toString("hex"),
        displayName: "Media User A",
      });
      const csrfA = regA.body.csrfToken as string;

      const connA = await agentA.post("/api/v1/linkedin/connect").set("x-csrf-token", csrfA);
      const stateA = new URL(connA.body.authorizeUrl as string).searchParams.get("state")!;
      const cbA = await agentA
        .get("/api/v1/linkedin/oauth/callback")
        .query({ state: stateA, code: "media-code-a" });
      const accountIdA = cbA.body.account.id as string;

      const sha = "a".repeat(64);

      // MIME & size validation
      const badMime = await agentA
        .post("/api/v1/media/initialize")
        .set("x-csrf-token", csrfA)
        .send({
          linkedAccountId: accountIdA,
          mediaType: "IMAGE",
          mimeType: "application/exe",
          fileName: "bad.exe",
          fileSizeBytes: 1024,
          sha256: sha,
        });
      expect(badMime.status).toBe(400);

      const tooBig = await agentA
        .post("/api/v1/media/initialize")
        .set("x-csrf-token", csrfA)
        .send({
          linkedAccountId: accountIdA,
          mediaType: "IMAGE",
          mimeType: "image/png",
          fileName: "huge.png",
          fileSizeBytes: 50 * 1024 * 1024,
          sha256: sha,
        });
      expect(tooBig.status).toBe(400);

      // Valid IMAGE initialize + complete + list
      const initImg = await agentA
        .post("/api/v1/media/initialize")
        .set("x-csrf-token", csrfA)
        .send({
          linkedAccountId: accountIdA,
          mediaType: "IMAGE",
          mimeType: "image/png",
          fileName: "diagram.png",
          fileSizeBytes: 4096,
          sha256: sha,
        });
      expect(initImg.status).toBe(201);
      expect(initImg.body.asset.status).toBe("INITIALIZED");
      expect(initImg.body.uploadUrl).toContain("mock-linkedin-upload.example");

      const compImg = await agentA
        .post(`/api/v1/media/${initImg.body.asset.id}/complete`)
        .set("x-csrf-token", csrfA);
      expect(compImg.status).toBe(200);
      expect(compImg.body.asset.status).toBe("READY");
      expect(compImg.body.postContent.media.id).toBe(initImg.body.asset.providerAssetUrn);
      expect(compImg.body.postContent.media.title).toBeUndefined();

      // Valid DOCUMENT initialize + complete (includes title)
      const initDoc = await agentA
        .post("/api/v1/media/initialize")
        .set("x-csrf-token", csrfA)
        .send({
          linkedAccountId: accountIdA,
          mediaType: "DOCUMENT",
          mimeType: "application/pdf",
          fileName: "architecture.pdf",
          fileSizeBytes: 16384,
          sha256: sha,
        });
      expect(initDoc.status).toBe(201);
      const compDoc = await agentA
        .post(`/api/v1/media/${initDoc.body.asset.id}/complete`)
        .set("x-csrf-token", csrfA);
      expect(compDoc.status).toBe(200);
      expect(compDoc.body.postContent.media.title).toBe("architecture.pdf");

      const listMediaRes = await agentA.get("/api/v1/media");
      expect(listMediaRes.status).toBe(200);
      expect(listMediaRes.body.media).toHaveLength(2);

      // Cross-tenant media complete -> 404
      const agentB = request.agent(appInstance.app);
      const regB = await agentB.post("/api/v1/auth/register").send({
        email: `${testPrefix}-media-b@example.com`,
        password: randomBytes(16).toString("hex"),
        displayName: "Media User B",
      });
      const csrfB = regB.body.csrfToken as string;
      const crossMedia = await agentB
        .post(`/api/v1/media/${initImg.body.asset.id}/complete`)
        .set("x-csrf-token", csrfB);
      expect(crossMedia.status).toBe(404);

      const crossInit = await agentB
        .post("/api/v1/media/initialize")
        .set("x-csrf-token", csrfB)
        .send({
          linkedAccountId: accountIdA,
          mediaType: "IMAGE",
          mimeType: "image/png",
          fileName: "steal.png",
          fileSizeBytes: 100,
          sha256: sha,
        });
      expect(crossInit.status).toBe(404);

      // Live HTTP media provider is blocked in NODE_ENV=test / LIVE_PUBLISH=false
      const liveApp = createApp({
        config: baseEnv(),
        logger: createLogger({ level: "silent", nodeEnv: "test" }),
        db,
        linkedInProvider: mockOAuthProvider,
        linkedInPublishingProvider: mockPubProvider,
      });
      await expect(
        liveApp.mediaService.initializeMediaUpload({
          userId: regA.body.user.id,
          linkedAccountId: accountIdA,
          mediaType: "IMAGE",
          mimeType: "image/png",
          fileName: "live-block.png",
          fileSizeBytes: 100,
          sha256: sha,
        }),
      ).rejects.toMatchObject({ statusCode: 403, code: "CAPABILITY_UNAVAILABLE" });
      await liveApp.mcpRuntime.close();

      await expect(
        createLiveMediaProvider().initializeUpload({
          endpoint: "https://api.linkedin.com/rest/images?action=initializeUpload",
          ownerUrn: "urn:li:person:1",
          mediaType: "IMAGE",
          fileSizeBytes: 100,
        }),
      ).rejects.toMatchObject({ statusCode: 500, code: "INTERNAL_ERROR" });

      // Null-prisma guards for schedulingService & mediaService
      const audit = createAuditService(null);
      const nullMedia = createMediaService({
        prisma: null,
        config: baseEnv(),
        mediaProvider: mockMediaProvider,
        audit,
      });
      await expect(nullMedia.listMedia(regA.body.user.id)).rejects.toMatchObject({
        statusCode: 503,
        code: "DATABASE_UNAVAILABLE",
      });
      const nullSched = createSchedulingService({
        prisma: null,
        publishingService: appInstance.publishingService,
        audit,
      });
      expect(await nullSched.processDueSchedules()).toBe(0);
      await expect(nullSched.getCalendar(regA.body.user.id)).rejects.toMatchObject({
        statusCode: 503,
        code: "DATABASE_UNAVAILABLE",
      });

      // Phase 6 MCP Tools + schedule:manage scope enforcement
      const dcrRes = await request(appInstance.app)
        .post("/oauth/register")
        .send({
          client_name: `${testPrefix}-mcp-client`,
          redirect_uris: ["http://127.0.0.1/cb"],
          grant_types: ["authorization_code"],
          response_types: ["code"],
        });
      const clientId = dcrRes.body.client_id as string;

      // Token WITHOUT schedule:manage
      const tokenNoSched = await mintMcpToken(
        agentA,
        csrfA,
        clientId,
        "http://127.0.0.1/cb",
        "draft:read draft:write",
      );
      const mcpNoSched = await connectMcp(tokenNoSched);
      try {
        const deniedCal = await mcpNoSched.callTool({
          name: "get_content_calendar",
          arguments: {},
        });
        expect(deniedCal.isError).toBe(true);

        const mediaMcp = await mcpNoSched.callTool({
          name: "list_media_assets",
          arguments: {},
        });
        expect(mediaMcp.isError).not.toBe(true);
        const mediaParsed = JSON.parse(
          (mediaMcp.content as Array<{ text?: string }>)[0]?.text ?? "{}",
        );
        expect(mediaParsed.media).toHaveLength(2);
      } finally {
        await mcpNoSched.close();
      }

      // Token WITH schedule:manage
      const t1 = new Date(Date.now() + 60 * 60_000).toISOString();
      const t2 = new Date(Date.now() + 3 * 60 * 60_000).toISOString();

      // Draft attachment with mediaAssetId & media-aware preview
      const draftMcpRes = await agentA.post("/api/v1/drafts").set("x-csrf-token", csrfA).send({
        linkedAccountId: accountIdA,
        text: "MCP scheduled post with media",
        visibility: "PUBLIC",
        mediaAssetId: initImg.body.asset.id,
      });
      expect(draftMcpRes.status).toBe(201);
      expect(draftMcpRes.body.draft.currentVersion.mediaAssetId).toBe(initImg.body.asset.id);

      const previewMediaRes = await agentA
        .post(`/api/v1/drafts/${draftMcpRes.body.draft.id}/preview`)
        .set("x-csrf-token", csrfA)
        .send({});
      expect(previewMediaRes.status).toBe(200);
      expect(previewMediaRes.body.preview.mediaAsset.id).toBe(initImg.body.asset.id);

      // Attaching unowned/nonexistent media asset fails with 404
      const badMediaAttach = await agentA.post("/api/v1/drafts").set("x-csrf-token", csrfA).send({
        linkedAccountId: accountIdA,
        text: "Invalid media attach",
        visibility: "PUBLIC",
        mediaAssetId: "99999999-9999-4999-8999-999999999999",
      });
      expect(badMediaAttach.status).toBe(404);

      // Draft preview with INITIALIZED (not yet READY) media warns cleanly
      const unreadyInit = await agentA
        .post("/api/v1/media/initialize")
        .set("x-csrf-token", csrfA)
        .send({
          linkedAccountId: accountIdA,
          mediaType: "IMAGE",
          mimeType: "image/png",
          fileName: "pending-upload.png",
          fileSizeBytes: 512,
          sha256: sha,
        });
      const unreadyDraft = await agentA.post("/api/v1/drafts").set("x-csrf-token", csrfA).send({
        linkedAccountId: accountIdA,
        text: "Draft with unready media",
        visibility: "PUBLIC",
        mediaAssetId: unreadyInit.body.asset.id,
      });
      const unreadyPreview = await agentA
        .post(`/api/v1/drafts/${unreadyDraft.body.draft.id}/preview`)
        .set("x-csrf-token", csrfA)
        .send({});
      expect(unreadyPreview.status).toBe(200);
      expect(
        unreadyPreview.body.preview.validation.warnings.some((w: string) =>
          w.includes("INITIALIZED"),
        ),
      ).toBe(true);

      const appMcpRes = await agentA
        .post(`/api/v1/drafts/${draftMcpRes.body.draft.id}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({
          draftVersionId: draftMcpRes.body.draft.currentVersionId,
          confirmExactContent: true,
          intendedScheduledForUtc: t1,
          intendedTimezone: "UTC",
        });

      const appMcpResched = await agentA
        .post(`/api/v1/drafts/${draftMcpRes.body.draft.id}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({
          draftVersionId: draftMcpRes.body.draft.currentVersionId,
          confirmExactContent: true,
          intendedScheduledForUtc: t2,
          intendedTimezone: "Europe/London",
        });

      const tokenWithSched = await mintMcpToken(
        agentA,
        csrfA,
        clientId,
        "http://127.0.0.1/cb",
        "draft:read schedule:manage",
      );
      const mcpSched = await connectMcp(tokenWithSched);
      try {
        const schedTool = await mcpSched.callTool({
          name: "schedule_post",
          arguments: {
            approvalId: appMcpRes.body.approval.id,
            scheduledForUtc: t1,
            timezone: "UTC",
          },
        });
        expect(schedTool.isError).not.toBe(true);
        const sId = JSON.parse((schedTool.content as Array<{ text?: string }>)[0]?.text ?? "{}")
          .schedule.id as string;

        const reschedTool = await mcpSched.callTool({
          name: "reschedule_post",
          arguments: {
            scheduleId: sId,
            approvalId: appMcpResched.body.approval.id,
            scheduledForUtc: t2,
            timezone: "Europe/London",
          },
        });
        expect(reschedTool.isError).not.toBe(true);

        const calTool = await mcpSched.callTool({
          name: "get_content_calendar",
          arguments: {
            from: new Date(Date.now() - 5000).toISOString(),
            to: new Date(Date.now() + 5 * 60 * 60_000).toISOString(),
          },
        });
        expect(calTool.isError).not.toBe(true);
        expect(
          JSON.parse((calTool.content as Array<{ text?: string }>)[0]?.text ?? "{}").schedules,
        ).toHaveLength(1);

        const cancelTool = await mcpSched.callTool({
          name: "cancel_scheduled_post",
          arguments: { scheduleId: sId },
        });
        expect(cancelTool.isError).not.toBe(true);
      } finally {
        await mcpSched.close();
      }

      // Abandoned media cleanup + Phase 5/7 config generator, metrics, webhook email & account deletion
      const staleInit = await agentA
        .post("/api/v1/media/initialize")
        .set("x-csrf-token", csrfA)
        .send({
          linkedAccountId: accountIdA,
          mediaType: "IMAGE",
          mimeType: "image/png",
          fileName: "abandoned.png",
          fileSizeBytes: 512,
          sha256: sha,
        });
      expect(staleInit.status).toBe(201);
      await db.prisma!.mediaAsset.update({
        where: { id: staleInit.body.asset.id },
        data: { createdAt: new Date(Date.now() - 48 * 60 * 60_000) },
      });
      const cleaned = await appInstance.mediaService.cleanupAbandonedMedia();
      expect(cleaned).toBeGreaterThanOrEqual(1);

      const cfgRes = await request(appInstance.app)
        .get("/api/v1/system/integrations/config")
        .query({ client: "cursor", baseUrl: "http://127.0.0.1:4000" });
      expect(cfgRes.status).toBe(200);
      expect(cfgRes.body.targetFile).toBe(".cursor/mcp.json");

      const badCfg = await request(appInstance.app)
        .get("/api/v1/system/integrations/config")
        .query({ client: "unknown-client" });
      expect(badCfg.status).toBe(400);

      const metricsRes = await request(appInstance.app).get("/api/v1/system/metrics");
      expect(metricsRes.status).toBe(200);
      expect(metricsRes.body.counters.mediaAssetsReady).toBeGreaterThanOrEqual(2);

      // Metrics endpoint & createApproval pairing guard when DB is null or incomplete scheduling args
      const badAppArgs = await agentA
        .post(`/api/v1/drafts/${draftMcpRes.body.draft.id}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({
          draftVersionId: draftMcpRes.body.draft.currentVersionId,
          confirmExactContent: true,
          intendedScheduledForUtc: t1,
        });
      expect(badAppArgs.status).toBe(400);

      const nullMetricsApp = createApp({
        config: baseEnv(),
        logger: createLogger({ level: "silent", nodeEnv: "test" }),
        db: createDatabaseClient(undefined),
      });
      const nullMetricsRes = await request(nullMetricsApp.app).get("/api/v1/system/metrics");
      expect(nullMetricsRes.status).toBe(200);
      expect(nullMetricsRes.body.database.status).toBe("unavailable");
      await nullMetricsApp.mcpRuntime.close();

      const webhookFetch = vi.fn(async () => new Response("ok", { status: 202 }));
      const webhookEmail = createEmailDeliveryAdapter("webhook", {
        webhookUrl: "https://mailer.example.test/send",
        webhookToken: "tok-test",
        fetchImpl: webhookFetch as unknown as typeof fetch,
      });
      await webhookEmail.sendVerification("v@example.com", "verify-tok-123");
      await webhookEmail.sendPasswordReset("v@example.com", "reset-tok-123");
      expect(webhookFetch).toHaveBeenCalledTimes(2);

      const failWebhook = createEmailDeliveryAdapter("webhook", {
        webhookUrl: "https://mailer.example.test/fail",
        fetchImpl: vi.fn(
          async () => new Response("err", { status: 500 }),
        ) as unknown as typeof fetch,
      });
      await expect(failWebhook.sendVerification("v@example.com", "tok")).rejects.toThrow(
        /HTTP 500/,
      );
      await expect(
        createEmailDeliveryAdapter("webhook").sendVerification("v@example.com", "tok"),
      ).rejects.toThrow(/EMAIL_WEBHOOK_URL/);

      // Account deletion test (wrong password -> 401; right password -> 200 & session revoked)
      const delPass = randomBytes(16).toString("hex");
      const delAgent = request.agent(appInstance.app);
      const delReg = await delAgent.post("/api/v1/auth/register").send({
        email: `${testPrefix}-del@example.com`,
        password: delPass,
        displayName: "Delete Me",
      });
      const delBad = await delAgent
        .delete("/api/v1/auth/account")
        .set("x-csrf-token", delReg.body.csrfToken)
        .send({ password: "wrong-password" });
      expect(delBad.status).toBe(401);

      const delOk = await delAgent
        .delete("/api/v1/auth/account")
        .set("x-csrf-token", delReg.body.csrfToken)
        .send({ password: delPass });
      expect(delOk.status).toBe(200);
      expect((await delAgent.get("/api/v1/auth/me")).status).toBe(401);
    });

    it("supports chat-native media ingestion, draft attachment, image publishing, and LinkedIn connect/disconnect MCP tools", async () => {
      const agent = request.agent(appInstance.app);
      const reg = await agent.post("/api/v1/auth/register").send({
        email: `${testPrefix}-chatmedia@example.com`,
        password: "StrongPassword!1234",
        displayName: "Chat Media User",
      });
      expect(reg.status).toBe(201);
      const csrf = reg.body.csrfToken as string;

      const start = await agent.post("/api/v1/linkedin/connect").set("x-csrf-token", csrf);
      const state = new URL(start.body.authorizeUrl as string).searchParams.get("state")!;
      await agent.get(`/api/v1/linkedin/oauth/callback?code=chat-media-code&state=${state}`);

      const dcr = await request(appInstance.app)
        .post("/oauth/register")
        .send({
          client_name: `${testPrefix}-chatmedia-client`,
          redirect_uris: ["http://127.0.0.1:8791/cb"],
        });
      const token = await mintMcpToken(
        agent,
        csrf,
        dcr.body.client_id,
        "http://127.0.0.1:8791/cb",
        "account:read account:manage draft:read draft:write publish:request publish:execute",
      );

      const client = new Client({ name: "chat-media-client", version: "1.0.0" });
      await client.connect(
        new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
          requestInit: { headers: { Authorization: `Bearer ${token}` } },
        }),
      );

      const connectRes = await client.callTool({
        name: "get_linkedin_connect_url",
        arguments: {},
      });
      const connectData = connectRes.structuredContent as {
        connectPageUrl: string;
        accounts: Array<{ id: string; status: string }>;
      };
      expect(connectData.connectPageUrl).toContain("/account");
      expect(connectData.accounts[0]?.status).toBe("CONNECTED");
      const accountId = connectData.accounts[0]!.id;

      // Reject bad magic bytes
      const badMagic = await client.callTool({
        name: "ingest_media_from_chat",
        arguments: {
          linkedAccountId: accountId,
          mediaType: "IMAGE",
          fileName: "fake.png",
          mimeType: "image/png",
          base64Data: Buffer.from("not-a-png-file").toString("base64"),
        },
      });
      expect(badMagic.isError).toBe(true);

      // Reject SSRF sourceUrl
      const ssrfUrl = await client.callTool({
        name: "ingest_media_from_chat",
        arguments: {
          linkedAccountId: accountId,
          mediaType: "IMAGE",
          fileName: "ssrf.png",
          mimeType: "image/png",
          sourceUrl: "https://127.0.0.1/secret.png",
        },
      });
      expect(ssrfUrl.isError).toBe(true);

      // Ingest valid PNG base64
      const validPng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]).toString(
        "base64",
      );
      const ingested = await client.callTool({
        name: "ingest_media_from_chat",
        arguments: {
          linkedAccountId: accountId,
          mediaType: "IMAGE",
          fileName: "chat-banner.png",
          mimeType: "image/png",
          base64Data: validPng,
        },
      });
      const asset = (ingested.structuredContent as { asset: { id: string; status: string } }).asset;
      expect(asset.status).toBe("READY");

      // Create draft, attach media, approve via web session, and publish with media
      const draftRes = await client.callTool({
        name: "create_draft",
        arguments: {
          linkedAccountId: accountId,
          text: "Post with chat-ingested PNG",
          visibility: "CONNECTIONS",
        },
      });
      const draftId = (draftRes.structuredContent as { draft: { id: string } }).draft.id;

      const attachedRes = await client.callTool({
        name: "attach_media_to_draft",
        arguments: { draftId, mediaAssetId: asset.id },
      });
      expect(
        (attachedRes.structuredContent as { draft: { currentVersion: { mediaAssetId: string } } })
          .draft.currentVersion.mediaAssetId,
      ).toBe(asset.id);

      const draftVersionId = (
        attachedRes.structuredContent as { draft: { currentVersionId: string } }
      ).draft.currentVersionId;
      await agent.post(`/api/v1/drafts/${draftId}/preview`).set("x-csrf-token", csrf).send({});
      const approvalRes = await agent
        .post(`/api/v1/drafts/${draftId}/approvals`)
        .set("x-csrf-token", csrf)
        .send({ draftVersionId, confirmExactContent: true });

      const pubRes = await client.callTool({
        name: "publish_post",
        arguments: {
          approvalId: approvalRes.body.approval.id,
          idempotencyKey: randomBytes(12).toString("hex"),
        },
      });
      expect(pubRes.isError).toBeFalsy();
      expect(publishSpy).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ mediaAssetId: asset.id }),
        expect.objectContaining({ mediaType: "IMAGE", title: "chat-banner.png" }),
      );

      // Disconnect via MCP
      const discRes = await client.callTool({
        name: "disconnect_linkedin_account",
        arguments: { accountId },
      });
      expect((discRes.structuredContent as { status: string }).status).toBe("disconnected");

      await client.close();
    });
  },
);
