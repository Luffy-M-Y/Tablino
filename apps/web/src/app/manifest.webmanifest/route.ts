import { buildUniversityWebAppManifest } from "@/lib/pwa-install.mjs";
import { getUniversityAppIdentity } from "@/lib/queries";
import { getCurrentUniversityIdOrNull } from "@/lib/university";

const NOT_FOUND = { status: 404, headers: { "Cache-Control": "no-store" } } as const;

// Manifeste de l'appli installable : propre à l'université de l'hôte ({slug}.{domaine}).
export async function GET() {
  let manifest: Record<string, unknown> | null = null;
  try {
    const universityId = await getCurrentUniversityIdOrNull();
    if (universityId !== null) {
      const university = await getUniversityAppIdentity(universityId);
      if (university !== null) manifest = buildUniversityWebAppManifest(university);
    }
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (manifest === null) return new Response(null, NOT_FOUND);

  return new Response(JSON.stringify(manifest), {
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
