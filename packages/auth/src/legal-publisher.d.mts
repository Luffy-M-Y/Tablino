export interface LegalPublisher {
  readonly name: string | null;
  readonly legalForm: string | null;
  readonly address: string | null;
  readonly registration: string | null;
  readonly publicationDirector: string | null;
  readonly hostName: string | null;
  readonly hostAddress: string | null;
}

export declare const LEGAL_PUBLISHER: LegalPublisher;
export declare function isLegalPublisherComplete(publisher: unknown): boolean;
export declare function decideLegalPublisherRefusal(nodeEnv: string | undefined, publisher: unknown): 503 | null;
