export interface LegalPage {
  readonly path: string;
  readonly label: string;
}

export interface LegalPublisher {
  readonly name: string | null;
  readonly legalForm: string | null;
  readonly address: string | null;
  readonly registration: string | null;
  readonly publicationDirector: string | null;
  readonly hostName: string | null;
  readonly hostAddress: string | null;
}

export declare const LEGAL_PAGES: readonly LegalPage[];
export declare const LEGAL_PUBLISHER: LegalPublisher;
export declare const LEGAL_PLACEHOLDER: string;
export declare function isLegalPublisherComplete(publisher: unknown): boolean;
export declare function decideLegalPublisherRefusal(nodeEnv: string | undefined, publisher: unknown): 503 | null;
export declare function isLegalPagePath(pathname: string): boolean;
export declare function buildLegalPageUrl(options: {
  rootDomain: string | undefined;
  secure: boolean;
  path: string;
}): string | null;
