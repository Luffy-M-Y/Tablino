export declare const LEGAL_LINK_PATHS: {
  readonly conditions: "/conditions";
  readonly privacy: "/confidentialite";
};
export declare function buildLegalLinkUrl(options: {
  studentRootDomain: string | undefined;
  secure: boolean;
  path: string;
}): string | null;
