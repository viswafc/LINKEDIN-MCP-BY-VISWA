import { createHash, createHmac } from "node:crypto";

export interface ObjectStorageAdapter {
  readonly enabled: boolean;
  putObject(input: {
    key: string;
    contentType: string;
    body: Uint8Array;
  }): Promise<{ key: string; url: string }>;
  deleteObject(key: string): Promise<void>;
}

function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

export function createObjectStorageAdapter(options: {
  endpoint?: string | undefined;
  bucket?: string | undefined;
  region?: string | undefined;
  accessKeyId?: string | undefined;
  secretAccessKey?: string | undefined;
  fetchImpl?: typeof fetch;
}): ObjectStorageAdapter {
  const { endpoint, bucket, region = "auto", accessKeyId, secretAccessKey } = options;
  const fetchFn = options.fetchImpl ?? fetch;
  const configured = Boolean(endpoint && bucket && accessKeyId && secretAccessKey);

  if (!configured) {
    return {
      enabled: false,
      async putObject() {
        throw new Error("Object storage is not configured");
      },
      async deleteObject() {
        // No-op when unconfigured
      },
    };
  }

  const baseEndpoint = endpoint!.replace(/\/$/, "");

  async function signedRequest(
    method: "PUT" | "DELETE",
    key: string,
    body?: Uint8Array,
    contentType?: string,
  ) {
    const cleanKey = key.replace(/^\/+/, "");
    const targetUrl = new URL(`${baseEndpoint}/${bucket}/${cleanKey}`);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex(body ?? "");

    const headers: Record<string, string> = {
      host: targetUrl.host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
    };
    if (contentType) {
      headers["content-type"] = contentType;
    }

    const sortedKeys = Object.keys(headers).sort();
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join("");
    const signedHeaders = sortedKeys.join(";");
    const canonicalRequest = [
      method,
      targetUrl.pathname,
      "",
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join("\n");

    const scope = `${dateStamp}/${region}/s3/aws4_request`;
    const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join(
      "\n",
    );

    const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, region);
    const kService = hmacSha256(kRegion, "s3");
    const kSigning = hmacSha256(kService, "aws4_request");
    const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");

    const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const res = await fetchFn(targetUrl.toString(), {
      method,
      headers: {
        ...headers,
        Authorization: authorization,
      },
      ...(body ? { body: Buffer.from(body) } : {}),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      throw new Error(`Object storage ${method} failed with HTTP ${res.status}`);
    }
    return targetUrl.toString();
  }

  return {
    enabled: true,

    async putObject(input) {
      const url = await signedRequest("PUT", input.key, input.body, input.contentType);
      return { key: input.key, url };
    },

    async deleteObject(key) {
      await signedRequest("DELETE", key);
    },
  };
}
