export function buildUniversityWebAppManifest(university: {
  name: unknown;
  acronym: unknown;
}): Record<string, unknown> | null;
export function detectInstallPlatform(navigatorInfo: {
  userAgent: unknown;
  maxTouchPoints: unknown;
}): "ios" | "android" | "other";
export function detectInstallBrowser(navigatorInfo: {
  userAgent: unknown;
  isBrave: unknown;
}): "chrome" | "brave" | "edge" | "samsung" | "opera" | "firefox" | "miui" | "other";
export function shortcutPermissionBrowserName(
  platform: "ios" | "android" | "other",
  browser: string,
): string | null;
export function shouldOfferChrome(platform: "ios" | "android" | "other", browser: string): boolean;
export function buildChromeIntentUrl(pageUrl: unknown): string | null;
