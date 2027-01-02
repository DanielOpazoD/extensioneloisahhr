/**
 * Canonical TypeScript boundary contracts for the Eloísa ↔ HHR MV3 extension.
 * Shared single source of truth for static checking (`npm run check:types`), humans, and AI.
 */

export type ClinicalReadErrorCode =
  | 'session_required'
  | 'permission_denied'
  | 'invalid_response'
  | 'source_timeout'
  | 'source_unavailable'
  | 'unexpected';

export interface ClinicalReadError extends Error {
  kind?: string;
  status?: number;
  code?: string;
  cause?: { name?: string; code?: string };
}

export interface RetryTransientOptions {
  signal?: AbortSignal | null;
  delayMs?: number;
  maxRetries?: number;
  shouldRetry?: (error: unknown) => boolean;
}

export interface HhrClinicalReadErrorsApi {
  readonly TRANSIENT_HTTP_STATUSES: readonly number[];
  create(kind: string, message: string, details?: Record<string, unknown>): ClinicalReadError;
  classify(error: ClinicalReadError): ClinicalReadErrorCode;
  errorMessage(error: unknown): string;
  isAbortLike(error: unknown): boolean;
  isTransientHttpStatus(status: unknown): boolean;
  isTransientNetworkError(error: unknown): boolean;
  isTransientHttpError(error: unknown): boolean;
  isTransientReadError(error: unknown): boolean;
  isTransientErrorMessage(message: unknown): boolean;
  formatHttpErrorMessage(status: unknown, url: unknown): string;
  retryDelayFor(baseMs: number, response?: { status?: unknown; headers?: { get?(name: string): string | null } } | null, maxMs?: number): number;
  waitAbortable(ms: number, signal?: AbortSignal | null): Promise<void>;
  retryTransient<T>(read: () => Promise<T>, options?: RetryTransientOptions): Promise<T>;
}

export interface HhrSharedUtilsApi {
  sendPrint(api: unknown, sender: unknown, base64: string): Promise<{ok?: boolean; error?: string; printTabId?: number; viewerTabId?: number}>;
  openDocument(blob: Blob): void;
  printHtml(html: string): Promise<void>;
  stripAccents(value: unknown): string;
  collapseSpace(value: unknown): string;
  plain(value: unknown): string;
  foldLower(value: unknown): string;
  alnumUpper(value: unknown): string;
  base64ToBytes(base64: string): Uint8Array;
  bytesToBase64(input: Uint8Array | ArrayBuffer): string;
  el(tag: string, attributes?: Record<string, unknown>, text?: string): HTMLElement;
  copyText(
    text: unknown,
    options?: { documentRef?: Document | null; windowRef?: Window | typeof globalThis | null; fallbackArea?: HTMLTextAreaElement }
  ): Promise<boolean>;
  materialIconKind(svg: Element | null | undefined): string;
}

export interface HhrClinicalFormattersApi {
  resolveNursingEncounterId(value: unknown): string;
  resolveEncounterId(value: unknown): string;
  isNursingRouteUrl(value: unknown): boolean;
  toIsoDate(value: unknown): string;
  toDateTime(value: unknown): string;
  normalizeClinicalDateTime(value: unknown): string;
  formatDateLabel(isoDate: unknown): string;
  formatDateTimeLabel(value: unknown): string;
  trendScale(low: number, high: number, counts?: boolean): number[];
  trendDays(first: string, last: string): string[];
  toPrescriptionDate(value: unknown): string;
  formatAgeLabel(birthDate: unknown, referenceValue?: unknown): string;
  formatRun(value: unknown): string;
  isTrueFlag(value: unknown): boolean;
  normalizedAuthor(value: unknown): string;
  authorKey(name: unknown): string;
}

export interface HhrAppOriginsApi {
  has(origin: unknown): boolean;
  matchesUrl(url: unknown): boolean;
  matchesRelayUrl(url: unknown): boolean;
  matchesPattern(url: unknown, pattern: unknown): boolean;
}

export interface HhrDeferredBundleEntry {
  readonly files: readonly string[];
  readonly css: readonly string[];
  isLoaded(scope?: Record<string, unknown>): boolean;
}

export interface HhrCenterBundleContractApi {
  readonly ALLOWED_ORIGIN: string;
  readonly files: readonly string[];
  readonly bundles: Readonly<Record<string, HhrDeferredBundleEntry>>;
  readonly mainCensusFallbackFiles: readonly string[];
  getBundle(name?: unknown): HhrDeferredBundleEntry | null;
  isLoaded(scope?: Record<string, unknown>): boolean;
  isAllowedSenderUrl(url: unknown): boolean;
}

export interface HhrExtensionDiagnosticSnapshotApi {
  readonly ALLOWED_DEGRADATION_CODES: readonly string[];
  build(options?: Record<string, unknown>): Record<string, unknown>;
  format(snapshot: Record<string, unknown>): string;
  classifyCensusError(result: Record<string, unknown> | null | undefined): string | null;
  createTracker(options?: Record<string, unknown>): {
    trackCensus<T>(readOperation: () => Promise<T>): Promise<T>;
    handleRequest(sender?: Record<string, unknown>): Promise<Record<string, unknown>>;
    recordDegradation(code: unknown): boolean;
    handleDegradationReport(
      message?: Record<string, unknown>,
      sender?: Record<string, unknown>
    ): Promise<Record<string, unknown>>;
    getDegradations(): readonly Record<string, unknown>[];
    getLastCensus(): Record<string, unknown> | null;
  };
}

export interface HhrOffscreenContractConfig {
  readonly version: number;
  readonly target: string;
  readonly documentPath: string;
  readonly maxPending: number;
  readonly minTimeoutMs: number;
  readonly maxTimeoutMs: number;
  readonly handshakeTimeoutMs: number;
}

export interface OffscreenCoordinatorLike {
  request(
    channel: 'spreadsheet' | 'pdf' | 'syslab',
    payload: Record<string, unknown>,
    options?: { timeoutMs?: number }
  ): Promise<Record<string, unknown>>;
}

export interface OffscreenDocumentClientDeps {
  offscreenCoordinator: OffscreenCoordinatorLike;
  bufferToBase64(buffer: ArrayBuffer): string;
  base64ToArrayBuffer(base64: string): ArrayBuffer;
  timeoutMs?: number;
}

export interface HhrOffscreenDocumentClientInstance {
  parseWorkbook(unusedSpreadsheet: unknown, data: ArrayBuffer | ArrayBufferView): Promise<unknown[]>;
  buildWorkbook(sheets: Array<{ name: string; rows: unknown[][]; cols?: number[]; autofilter?: boolean }>): Promise<string>;
  readonly pdfPrint: {
    preparePdfForBrowserPrint(buffer: ArrayBuffer | ArrayBufferView, title?: string): Promise<ArrayBuffer>;
    mergePdfBuffers(buffers: Array<ArrayBuffer | ArrayBufferView>): Promise<ArrayBuffer>;
  };
  readonly epicrisisPdf: {
    correctEpicrisisPrescriptionPages(
      buffer: ArrayBuffer | ArrayBufferView,
      helper: { extractOfficialEpicrisisLayout: (data: ArrayBuffer | ArrayBufferView) => Promise<unknown> },
      pdfLib?: unknown,
      options?: Record<string, unknown>
    ): Promise<ArrayBuffer>;
  };
  readonly prescriptionPdf: {
    generateProfessionalPrescriptionPdf(options: Record<string, unknown>): Promise<ArrayBuffer>;
  };
  readonly examRequestPdf: {
    generateIntegratedExamRequestPdf(options: Record<string, unknown>): Promise<ArrayBuffer>;
  };
  readonly imagingPrint: {
    fill(
      template: { pdfFields?: (view: unknown, physician: string) => unknown[] },
      templateBuffer: ArrayBuffer | ArrayBufferView,
      view: unknown,
      physician: string,
      marks?: unknown[]
    ): Promise<Uint8Array>;
  };
  renderDayAnnex(args: { model: unknown; patient: unknown; generatedAt: unknown }): Promise<ArrayBuffer>;
  mergeRawPdfs(buffers: Array<ArrayBuffer | ArrayBufferView>, ignoreEncryption?: boolean): Promise<ArrayBuffer>;
  readonly syslabPdfOps: {
    countPages(base64: string): Promise<number>;
    mergeBase64Pdfs(buffersBase64: string[]): Promise<{ buffer: Uint8Array; pageCount: number }>;
  };
}

export interface HhrDomObserverHubOptions {
  childList?: boolean;
  attributes?: string[];
  coalesce?: 'none' | 'raf';
}

export interface HhrDomObserverHubStats {
  tree: number;
  body: number;
  rootAttributes: number;
  scoped: number;
  dayWatchers: number;
  activeObservers: number;
}

export interface HhrDomObserverHubElementOptions {
  childList?: boolean;
  subtree?: boolean;
  attributes?: boolean;
  attributeFilter?: string[] | null;
  characterData?: boolean;
  coalesce?: 'none' | 'raf';
}

export interface HhrDomObserverHubPerf {
  callbacks: number;
  totalMs: number;
  maxMs: number;
}

export interface HhrDomObserverHubApi {
  watchTree(callback: (records?: MutationRecord[]) => void, options?: HhrDomObserverHubOptions): () => void;
  watchBodyChildren(
    callback: (records?: MutationRecord[]) => void,
    options?: Pick<HhrDomObserverHubOptions, 'coalesce'>
  ): () => void;
  watchRootAttribute(
    attributeName: string,
    callback: (records?: MutationRecord[]) => void,
    options?: Pick<HhrDomObserverHubOptions, 'coalesce'>
  ): () => void;
  watchElement(
    target: Node,
    callback: (records?: MutationRecord[]) => void,
    options?: HhrDomObserverHubElementOptions
  ): () => void;
  watchDayChange(callback: (dayKey?: string) => void): () => void;
  isEphemeralNoiseRecord(record: MutationRecord | null | undefined): boolean;
  stats(): HhrDomObserverHubStats;
  perf(): HhrDomObserverHubPerf;
  resetPerf(): void;
}

export interface FichaSessionInfo {
  auth: string;
  facId: string;
  practitionerId: string;
  practitionerName?: string;
  roleId?: string;
  roleName?: string;
  expiresAt?: number;
  baseUrl?: string;
}

export interface FichaDomHints {
  treatingPhysicianByEncounterId?: Record<string, string>;
  documentTypeByEncounterId?: Record<string, string>;
  documentTypeByIdentifier?: Record<string, string>;
}

export interface ExtensionHealthSourceStatus {
  status: 'ready' | 'missing' | 'stale' | 'error';
  reason?: string;
  tabCount?: number;
  practitionerName?: string;
  sessionVerified?: boolean;
}

export interface ExtensionHealthReport {
  ok: boolean;
  version: string;
  protocolVersion: number;
  fichaMedico: ExtensionHealthSourceStatus;
  gestionCamas: ExtensionHealthSourceStatus;
  checkedAt?: number;
}

export interface WorkerRouteEntry {
  readonly handle: (message: Record<string, unknown>, sender?: Record<string, unknown>) => unknown;
  readonly fallback: string;
}

declare global {
  var HhrClinicalReadErrors: HhrClinicalReadErrorsApi;
  var HhrClinicalFormatters: HhrClinicalFormattersApi;
  var HhrSharedUtils: HhrSharedUtilsApi;
  var HhrAppOrigins: HhrAppOriginsApi;
  var HhrCenterBundleContract: HhrCenterBundleContractApi;
  var HhrExtensionDiagnosticSnapshot: HhrExtensionDiagnosticSnapshotApi;
  var HhrOffscreenContract: HhrOffscreenContractConfig;
  var HhrOffscreenDocumentClient: {
    create(dependencies: OffscreenDocumentClientDeps): HhrOffscreenDocumentClientInstance;
  };
  var HhrDomObserverHub: HhrDomObserverHubApi;
  var HhrWorkerRoutes: {
    create(ctx: Record<string, any>): Readonly<Record<string, WorkerRouteEntry>>;
    runtimeRoute(
      handle: WorkerRouteEntry['handle'],
      fallback: string
    ): WorkerRouteEntry;
  };
}
