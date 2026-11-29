export function buildUniversityWebAppManifest(university: {
  name: unknown;
  acronym: unknown;
}): Record<string, unknown> | null;
export function detectInstallPlatform(navigatorInfo: {
  userAgent: unknown;
  maxTouchPoints: unknown;
}): "ios" | "android" | "other";
