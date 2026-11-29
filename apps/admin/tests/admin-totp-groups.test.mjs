import assert from "node:assert/strict";
import test from "node:test";
import { groupAdminTotpTargets } from "../src/lib/admin-totp-groups.mjs";

test("2FA des admins : siège séparé des universités, universités par ordre alphabétique", () => {
  const targets = [
    { id: "e", role: "super_admin_editor", universityName: null },
    { id: "l", role: "super_admin_lector", universityName: null },
    { id: "u1", role: "university_admin", universityName: "Institut Supérieur de Technologie" },
    { id: "u2", role: "university_admin", universityName: "Institut Superieur de la Communication" },
    { id: "u3", role: "university_admin", universityName: "Institut Supérieur de Technologie" },
  ];
  const { headquarters, universities } = groupAdminTotpTargets(targets);
  assert.deepEqual(headquarters.map((t) => t.id), ["e", "l"]);
  assert.deepEqual(universities.map((g) => g.universityName), [
    "Institut Superieur de la Communication",
    "Institut Supérieur de Technologie",
  ]);
  assert.deepEqual(universities[1].admins.map((t) => t.id), ["u1", "u3"]);
});

test("2FA des admins : liste vide ou invalide, université sans nom", () => {
  assert.deepEqual(groupAdminTotpTargets([]), { headquarters: [], universities: [] });
  assert.deepEqual(groupAdminTotpTargets(null), { headquarters: [], universities: [] });
  const { universities } = groupAdminTotpTargets([{ id: "u", role: "university_admin", universityName: "  " }]);
  assert.deepEqual(universities, [{ universityName: "Université inconnue", admins: [{ id: "u", role: "university_admin", universityName: "  " }] }]);
});
