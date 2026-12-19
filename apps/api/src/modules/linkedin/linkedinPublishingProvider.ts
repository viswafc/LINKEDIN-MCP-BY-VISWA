import {
  LINKEDIN_MAX_IMAGES_PER_POST,
  LINKEDIN_POST_MAX_LENGTH,
  type FailureCategory,
  type MediaType,
} from "@linkedin-mcp/shared";
import type { CanonicalPublicationIntent } from "../publishing/canonicalIntent.js";

const LINKEDIN_POSTS_URL = "https://api.linkedin.com/rest/posts";
// LinkedIn Posts API `commentary` uses Little Text Format; unescaped reserved delimiters
// (especially `(` `)` `[` `]` `{` `}` `_` `*` `#` `@` etc.) cause silent truncation.
const LITTLE_TEXT_RESERVED_RE = /[\\|{}@[\]()<>#*_~]/g;

export function formatLinkedInCommentary(text: string): string {
  return text.replace(LITTLE_TEXT_RESERVED_RE, (ch) => `\\${ch}`);
}

export type ProviderPublishOutcome =
  | {
      kind: "PUBLISHED";
      providerPostId: string;
      statusCode: number;
      requestId: string | null;
    }
  | {
      kind: "FAILED";
      errorCategory: FailureCategory;
      statusCode: number | null;
      requestId: string | null;
      safeMessage: string;
    }
  | {
      kind: "OUTCOME_UNKNOWN";
      errorCategory: "OUTCOME_UNKNOWN";
      statusCode: number | null;
      requestId: string | null;
      safeMessage: string;
    };

export interface LinkedInPostMediaAttachment {
  providerAssetUrn: string;
  mediaType: MediaType;
  title?: string;
  altText?: string | null;
}

export interface LinkedInPublishingProvider {
  readonly isLiveHttpProvider: boolean;
  publishTextPost(
    ctx: { accessToken: string; apiVersion: string; timeoutMs: number },
    intent: CanonicalPublicationIntent,
    media?: LinkedInPostMediaAttachment | LinkedInPostMediaAttachment[],
  ): Promise<ProviderPublishOutcome>;
}

function mapHttpErrorCategory(status: number): FailureCategory {
  if (status === 401) return "PROVIDER_UNAUTHORIZED";
  if (status === 403) return "PROVIDER_FORBIDDEN";
  if (status === 429) return "PROVIDER_RATE_LIMITED";
  if (status === 400 || status === 422) return "PROVIDER_VALIDATION_FAILED";
  if (status >= 500) return "PROVIDER_UNAVAILABLE";
  return "INTERNAL_ERROR";
}

export function createLinkedInPublishingProvider(
  fetchImpl: typeof fetch = fetch,
): LinkedInPublishingProvider {
  return {
    isLiveHttpProvider: true,

    async publishTextPost(ctx, intent, media): Promise<ProviderPublishOutcome> {
      const charCount = Array.from(intent.text).length;
      if (charCount === 0 || charCount > LINKEDIN_POST_MAX_LENGTH) {
        return {
          kind: "FAILED",
          errorCategory: "PROVIDER_VALIDATION_FAILED",
          statusCode: 400,
          requestId: null,
          safeMessage: `Caption length (${charCount}) exceeds LinkedIn limit (${LINKEDIN_POST_MAX_LENGTH}) or is empty.`,
        };
      }

      const mediaList = Array.isArray(media) ? media : media ? [media] : [];
      if (mediaList.length > LINKEDIN_MAX_IMAGES_PER_POST) {
        return {
          kind: "FAILED",
          errorCategory: "PROVIDER_VALIDATION_FAILED",
          statusCode: 400,
          requestId: null,
          safeMessage: `Attachment count (${mediaList.length}) exceeds LinkedIn multi-image limit (${LINKEDIN_MAX_IMAGES_PER_POST}).`,
        };
      }
      if (mediaList.length >= 2 && mediaList.some((m) => m.mediaType !== "IMAGE")) {
        return {
          kind: "FAILED",
          errorCategory: "PROVIDER_VALIDATION_FAILED",
          statusCode: 400,
          requestId: null,
          safeMessage: "LinkedIn multi-image posts only support IMAGE attachments.",
        };
      }

      const contentBlock =
        mediaList.length === 0
          ? {}
          : mediaList.length === 1
            ? {
                content: {
                  media: {
                    id: mediaList[0]!.providerAssetUrn,
                    ...(mediaList[0]!.mediaType !== "IMAGE" && mediaList[0]!.title
                      ? { title: mediaList[0]!.title }
                      : {}),
                    ...(mediaList[0]!.mediaType === "IMAGE" && mediaList[0]!.altText
                      ? { altText: mediaList[0]!.altText }
                      : {}),
                  },
                },
              }
            : {
                content: {
                  multiImage: {
                    images: mediaList.map((m) => ({
                      id: m.providerAssetUrn,
                      ...(m.altText ? { altText: m.altText } : {}),
                    })),
                  },
                },
              };

      const commentary = formatLinkedInCommentary(intent.text);
      const payload = {
        author: intent.providerAuthorUrn,
        commentary,
        visibility: intent.visibility,
        distribution: {
          feedDistribution: "MAIN_FEED",
          targetEntities: [],
          thirdPartyDistributionChannels: [],
        },
        ...contentBlock,
        lifecycleState: "PUBLISHED",
        isReshareDisabledByAuthor: false,
      };

      let response: Response;
      try {
        response = await fetchImpl(LINKEDIN_POSTS_URL, {
          method: "POST",
          redirect: "manual",
          headers: {
            Authorization: `Bearer ${ctx.accessToken}`,
            "LinkedIn-Version": ctx.apiVersion,
            "X-Restli-Protocol-Version": "2.0.0",
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(ctx.timeoutMs),
        });
      } catch {
        // Network timeout/abort after request transmission may have created the post on LinkedIn.
        return {
          kind: "OUTCOME_UNKNOWN",
          errorCategory: "OUTCOME_UNKNOWN",
          statusCode: null,
          requestId: null,
          safeMessage:
            "LinkedIn request timed out or failed over the network; do not retry until verified manually on LinkedIn.",
        };
      }

      const requestId = response.headers.get("x-li-uuid") ?? response.headers.get("x-request-id");

      if (response.status === 201) {
        const postId = response.headers.get("x-restli-id")?.trim() ?? "";
        if (!postId) {
          return {
            kind: "OUTCOME_UNKNOWN",
            errorCategory: "OUTCOME_UNKNOWN",
            statusCode: 201,
            requestId,
            safeMessage:
              "LinkedIn returned HTTP 201 without an x-restli-id header; verify on LinkedIn before taking any further action.",
          };
        }
        return {
          kind: "PUBLISHED",
          providerPostId: postId,
          statusCode: 201,
          requestId,
        };
      }

      if (response.status >= 500 || (response.status >= 300 && response.status < 400)) {
        return {
          kind: "OUTCOME_UNKNOWN",
          errorCategory: "OUTCOME_UNKNOWN",
          statusCode: response.status,
          requestId,
          safeMessage: `LinkedIn returned ambiguous HTTP ${response.status}; verify on LinkedIn before retrying.`,
        };
      }

      const category = mapHttpErrorCategory(response.status);
      return {
        kind: "FAILED",
        errorCategory: category,
        statusCode: response.status,
        requestId,
        safeMessage: `LinkedIn rejected publication with HTTP ${response.status} (${category}).`,
      };
    },
  };
}
