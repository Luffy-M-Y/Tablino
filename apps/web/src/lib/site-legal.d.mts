export {
  LEGAL_PUBLISHER,
  decideLegalPublisherRefusal,
  isLegalPublisherComplete,
  type LegalPublisher,
} from "@tablino/auth/legal-publisher";

export interface LegalPage {
  readonly path: string;
  readonly label: string;
}

export declare const LEGAL_PAGES: readonly LegalPage[];
export declare const LEGAL_PLACEHOLDER: string;
export declare function isLegalPagePath(pathname: string): boolean;
export declare function buildLegalPageUrl(options: {
  rootDomain: string | undefined;
  secure: boolean;
  path: string;
}): string | null;
