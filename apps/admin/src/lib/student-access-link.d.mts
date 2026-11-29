export const STUDENT_INSTALL_PATH: "/installer";
export function buildStudentInstallUrl(input: {
  slug: unknown;
  studentRootDomain: unknown;
  secure: boolean;
}): string | null;
