/**
 * Range les comptes de la section « Double authentification des admins » :
 * admins du siège d'abord, puis admins d'université regroupés par université (ordre alphabétique).
 * @template {{ role: string, universityName: string | null }} T
 * @param {readonly T[]} targets
 * @returns {{ headquarters: T[], universities: { universityName: string, admins: T[] }[] }}
 */
export function groupAdminTotpTargets(targets) {
  const headquarters = [];
  const byUniversity = new Map();
  for (const target of Array.isArray(targets) ? targets : []) {
    if (target.role !== "university_admin") {
      headquarters.push(target);
      continue;
    }
    const universityName = target.universityName?.trim() || "Université inconnue";
    const admins = byUniversity.get(universityName) ?? [];
    admins.push(target);
    byUniversity.set(universityName, admins);
  }
  const universities = [...byUniversity.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "fr", { sensitivity: "base" }))
    .map(([universityName, admins]) => ({ universityName, admins }));
  return { headquarters, universities };
}
