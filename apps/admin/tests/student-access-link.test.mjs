import assert from "node:assert/strict";
import test from "node:test";
import { buildStudentInstallUrl } from "../src/lib/student-access-link.mjs";

test("lien étudiant : page /installer de l'université, https en production, http en local", () => {
  assert.equal(
    buildStudentInstallUrl({ slug: "iscom", studentRootDomain: "tablino.app", secure: true }),
    "https://iscom.tablino.app/installer",
  );
  assert.equal(
    buildStudentInstallUrl({ slug: "iscom-bobo", studentRootDomain: "localhost:3000", secure: false }),
    "http://iscom-bobo.localhost:3000/installer",
  );
});

test("lien étudiant : slug ou domaine invalide → aucun lien", () => {
  for (const slug of ["", "ISCOM", "u-", "-iscom", "a/b", "iscom.evil", null, undefined, 42, "a".repeat(58)]) {
    assert.equal(buildStudentInstallUrl({ slug, studentRootDomain: "tablino.app", secure: true }), null, String(slug));
  }
  for (const studentRootDomain of ["", " tablino.app", "tablino..app", "evil.com/x", "tablino.app:99999", undefined, null]) {
    assert.equal(buildStudentInstallUrl({ slug: "iscom", studentRootDomain, secure: true }), null, String(studentRootDomain));
  }
});
