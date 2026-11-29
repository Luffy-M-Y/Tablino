export function groupAdminTotpTargets<T extends { role: string; universityName: string | null }>(
  targets: readonly T[],
): { headquarters: T[]; universities: { universityName: string; admins: T[] }[] };
