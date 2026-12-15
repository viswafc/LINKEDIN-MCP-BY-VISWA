import pino, { type Logger } from "pino";

const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "req.headers['x-api-key']",
  "res.headers['set-cookie']",
  "*.password",
  "*.secret",
  "*.accessToken",
  "*.access_token",
  "*.refreshToken",
  "*.refresh_token",
  "*.clientSecret",
  "*.client_secret",
  "*.databaseUrl",
  "*.DATABASE_URL",
];

export function createLogger(options: { level: string; nodeEnv: string }): Logger {
  const isDev = options.nodeEnv === "development";

  return pino({
    level: options.nodeEnv === "test" ? "silent" : options.level,
    redact: {
      paths: REDACT_PATHS,
      censor: "[REDACTED]",
    },
    ...(isDev
      ? {
          transport: {
            target: "pino-pretty",
            options: {
              colorize: true,
              translateTime: "SYS:standard",
              ignore: "pid,hostname",
            },
          },
        }
      : {}),
  });
}
