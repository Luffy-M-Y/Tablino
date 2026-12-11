// Données de départ des tests d'intégration (base jetable seulement).
import { randomUUID } from "node:crypto";

type Role = "super_admin" | "super_admin_editor" | "super_admin_lector" | "university_admin" | "student";

let counter = 0;

/** Adresse unique, jamais réelle (domaine réservé .invalid). */
export function uniqueEmail(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}-${randomUUID().slice(0, 8)}@tablino.invalid`;
}

export async function insertUser(input: {
  role: Role;
  email?: string;
  universityId?: string | null;
  revoked?: boolean;
  passwordHash?: string | null;
}): Promise<{ id: string; email: string }> {
  const { db } = await import("../src/client");
  const schema = await import("../src/schema");
  const email = input.email ?? uniqueEmail(input.role);
  const [row] = await db
    .insert(schema.users)
    .values({
      email,
      role: input.role,
      universityId: input.universityId ?? null,
      revokedAt: input.revoked ? new Date() : null,
      passwordHash: input.passwordHash ?? null,
      emailVerified: new Date(),
    })
    .returning({ id: schema.users.id, email: schema.users.email });
  return row;
}

export async function insertUniversity(input: {
  slug?: string;
  status?: "pending" | "approved" | "active";
  visibility?: "private" | "public";
  acronym?: string | null;
} = {}): Promise<{ id: string; slug: string }> {
  const { db } = await import("../src/client");
  const schema = await import("../src/schema");
  counter += 1;
  const slug = input.slug ?? `univ-${counter}-${randomUUID().slice(0, 6)}`;
  const [row] = await db
    .insert(schema.universities)
    .values({
      name: `Université ${slug}`,
      slug,
      status: input.status ?? "active",
      visibility: input.visibility ?? "private",
      acronym: input.acronym ?? null,
    })
    .returning({ id: schema.universities.id, slug: schema.universities.slug });
  return row;
}
