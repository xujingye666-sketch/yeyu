// Classic-script globals that the type-checked app/ scripts read from the scripts loaded around them.
// Only the fields those reads touch are declared.

interface AppChatMessage {
  seq: number;
  role: string;
}
interface AppChatSession {
  id: string;
  msgs: AppChatMessage[];
}
interface AppChatBox {
  activeSid: string;
  sessions: AppChatSession[];
}
interface AppCharacter {
  id: string;
}
interface AppData {
  currentCharId: string | null;
  characters: AppCharacter[];
  chats: { [charId: string]: AppChatBox | undefined };
  settings: { reasoningEffort: string };
}
/** The reading position captureChatReadingAnchor takes (80-messages-generation.js). */
type AppChatReadingAnchor =
  | { bottom: true }
  | { scrollTop: number }
  | {
      idx: number;
      seq: number | null;
      offset: number;
      text: string;
      tag?: string;
      path?: number[] | null;
      frameIndex?: number | null;
    };
interface AppChatViewportState {
  mode: 'follow' | 'reading';
  reason: string;
  epoch: number;
  renderId: number;
  contextId: number;
  charId: string | null;
  sessionId: string | null;
  follow: boolean;
  anchor: AppChatReadingAnchor | null;
}
/** The fixed request options of a model route (MODEL_ROUTE_DEFINITIONS, 05-runtime.js). */
interface AppRouteRequestOptions {
  structured?: boolean;
  disableThinking?: boolean;
}
/** A model route: resolveApiRoute (05-runtime.js) or a connectivity-test route (20-prompt-memory-settings.js). */
interface AppProviderRoute {
  protocol: string;
  apiUrl: string;
  apiKey: string;
  model: string;
  reasoningEffort: string;
  headers?: { [name: string]: string };
  /** Capabilities a provider refused during this request; false marks one as unsupported. */
  capabilities?: { [capability: string]: boolean | undefined };
  requestOptions?: AppRouteRequestOptions | null;
}

// 05-runtime.js; null until bootstrap loads the data.
declare let D: AppData | null;
declare let _storageHealth: {
  source: string;
  lastSaveAt: number;
  lastSaveMode: string;
  lastError: string;
  readOnlyFallback: boolean;
};
declare function antiFilterToolName(name: unknown): boolean;
declare function getActiveSession(charId: string): AppChatSession;
declare function streamDraftHash(value: unknown): string;
declare function normalizeApiBase(url: unknown): string;
declare function providerThinkingDisableDialect(body: OpenRecord): string;
declare function rejectedProviderCapability(status: number, text: string, body: OpenRecord): string;
declare function providerErrorText(raw: unknown): string;
declare function fetchCompatibleCompletion(
  route: AppProviderRoute,
  body: OpenRecord,
  signal?: AbortSignal | null,
  options?: { conversationId?: string; retryCapabilities?: boolean }
): Promise<Response>;
// 10-ui-core.js
declare const $: (id: string) => HTMLElement | null;
declare function markGenerationInterruption(error: Error, kind: string): Error;
declare function toast(msg: string, type?: string, action?: { label: string; run: () => void }): void;
declare function uiIcon(name: string): string;
// 33-risu-execution.js
declare var _risuExecutions: Set<AbortController>;
declare function cancelRisuExecutions(session?: AppChatSession): void;
// 45-expressions.js
declare function cancelExpressionClassification(): void;
// 52-mvu-runtime.js
declare function stopMvuRuntime(char: AppCharacter, session: AppChatSession | null | undefined): boolean;
// 57-preset-round-preview.js
declare function cancelPresetRoundPreviewBuild(): void;
declare function resumePresetRoundPreview(): void;
// 63-reply-notice.js
declare function syncReplyStatus(): void;
// 64-stream-drafts.js
declare function flushStreamDrafts(reason?: string): Promise<boolean>;
// 66-stscript-commands.js
/** Why each command the runtime does not provide is unavailable, by name. */
declare var STSCRIPT_UNAVAILABLE: { [name: string]: string | undefined };
declare function stscriptDryRunCall(
  controller: StscriptAbortController | null,
  command: StscriptCommand,
  args: StscriptArgs,
  value: unknown
): { value: string } | null;
declare function stscriptExpandHostMacros(
  text: string,
  values: string[],
  controller: StscriptAbortController | null
): string;
declare function stscriptJoin(value: unknown): string;
// 67-quick-reply.js: one entry per running quick reply set, true when it prevents auto execution.
declare var _qrAbort: StscriptAbortController | null;
declare var _qrRun: { set: string; label: string } | null;
declare var _qrPreventAuto: boolean[];
declare function stopStscriptRun(): void;
// 69-quick-reply-ui.js
declare function qrHasActiveRun(): boolean;
// 68-generation-commit.js
declare function adoptChatViewportFollow(reason?: string): number;
declare function adoptChatViewportReading(reason: string, anchor?: AppChatReadingAnchor | null): number;
declare function getChatViewportState(): AppChatViewportState;
declare function isNearChatBottom(ct: HTMLElement | null): boolean;
declare function clearStreamCursors(root?: ParentNode): void;
declare function generationCardEventTailPending(session: AppChatSession): boolean;
// 70-api.js
declare function applyThinkingForRoute(
  body: OpenRecord,
  route: AppProviderRoute,
  options?: (AppRouteRequestOptions & { settings?: OpenRecord; route?: string }) | null
): OpenRecord;
// 72-stream-response.js
declare var completionFromJsonResponse: (json: unknown) => { content: string };
declare function noteGenerationStateForStreamIndicator(state: GenerationState): void;
declare function removeStreamRow(): void;
declare function sessionMessagesShown(session: AppChatSession): AppChatSession['msgs'];
declare var _unshownReply: { target: GenerationTarget } | null;
declare function showUnshownReply(session: AppChatSession): void;
declare function chatShowsGenerationInline(): boolean;
// 73-card-frontend.js
declare var CARD_FRONTEND_TAVERN_EVENT_VALUES: {
  readonly GENERATION_STOPPED: 'generation_stopped';
  readonly [event: string]: string;
};
declare function cardFrontendBroadcastEvent(name: string, args: unknown[]): number;
declare function cardFrontendRoundPreparing(target: GenerationTarget): boolean;
declare function cardFrontendAwaitBroadcastEvent(
  name: string,
  args: unknown[],
  options?: { session?: AppChatSession | null; signal?: AbortSignal }
): Promise<unknown[]>;
declare function cardFrontendRoundForgetReply(target: GenerationTarget): void;
declare function cardScriptSendInterceptHostStop(): boolean;
declare function resumeCardScriptRestart(): void;
// 76-preset-task-runtime.js
declare function presetTaskCall(method: string, value?: unknown, options?: unknown): Promise<unknown>;
// 80-messages-generation.js
declare function getChar(): AppCharacter | null;
declare function captureChatReadingAnchor(forceVisual?: boolean, outsideFrames?: boolean): AppChatReadingAnchor | null;
// 82-generation-coordinator.js
declare var _cardFrontendGenerations: Map<string, unknown>;
declare function cancelCardFrontendGeneration(live?: unknown): boolean;
declare function sendMessage(options?: unknown): Promise<unknown>;
// 84-speech.js
declare function speechGenerationStarted(target: GenerationTarget): void;
// 86-image-generation.js
declare var _messageImageRuns: Map<string, unknown>;
// 90-session-chat-ui.js
declare function syncChatHeaderTyping(): void;
// 91-branch-return.js
declare function syncBranchReturnUndoButtons(): void;

// Read by app/31-card-dependencies.js through its root object; the reads it guards with a typeof test are absent
// when the analyzer runs alone.
/** cardScriptStack (46-card-script-model.js). */
interface AppCardScriptStack {
  stScripts: OpenRecord[];
  libraries: AppCardScriptLibraries;
}
/** cardScriptLibraryScan (73-card-frontend.js); runtimeRemotes is missing from the stack built without that scan. */
interface AppCardScriptLibraries {
  scripts: AppCardScriptLibraryRow[];
  active: AppCardScriptLibraryRow[];
  disabled: AppCardScriptLibraryRow[];
  unsupported: AppCardScriptRow[];
  remotes: { name: string; address: string; source: string }[];
  runtimeRemotes?: string[];
}
/** A TavernHelper script row (cardFrontendAllScriptRows, 74-host-write-contract.js). */
interface AppCardScriptRow {
  name: string;
  type: string;
  content: string;
  source: string;
}
interface AppCardScriptLibraryRow extends AppCardScriptRow {
  /** Host functions the script calls that the runtime does not provide. */
  missing: string[];
}
/** cardFrontendScan (73-card-frontend.js). */
interface AppCardFrontendScan {
  count: number;
  remotes: string[];
  runtimeRemotes: string[];
  missing: string[];
  usesParent: boolean;
  usesHostInput: boolean;
}
// 32-risu-runtime.js
declare function isRisuCharacter(char: OpenRecord): boolean;
declare function risuDependencyReport(char: OpenRecord): CardDependencyReport;
// 46-card-script-model.js
declare function cardScriptStack(char: OpenRecord): AppCardScriptStack | null;
declare function cardScriptsEnabled(char: OpenRecord): boolean;
// 52-mvu-runtime.js
declare function mvuSchemaScripts(char: OpenRecord): unknown[];
declare function mvuDeclaredSchemaScripts(char: OpenRecord): unknown[];
declare function mvuBundleScripts(char: OpenRecord): unknown[];
declare function mvuRuntimeOwner(char: OpenRecord): 'bundle' | 'local' | '';
declare function mvuPrepareSchemaSource(char: OpenRecord): { source: string; signature: string };
declare function mvuEnabled(char: OpenRecord): boolean;
// 53-regex-scripts.js
declare function regexScriptStaticReason(script: unknown): string;
// 73-card-frontend.js
declare function cardFrontendReady(char: OpenRecord): boolean;
declare function cardFrontendScan(char: OpenRecord): AppCardFrontendScan;
declare function cardFrontendSegments(source: unknown): unknown[];
// What app/31-card-dependencies.js installs; its data shapes are typedefs in that file.
declare var YeyuCardDependencies: CardDependenciesApi;
declare var analyzeCardDependencies: CardDependenciesApi['analyze'];

// Read by core/wheel-scheme-engine.js; defined in 00-defaults.js, absent when the engine runs alone.
declare const DEFAULT_WHEEL_SCHEME_BIOGRAPHY_PROMPT: string;

/** What core/wheel-scheme-engine.js installs; its data shapes are typedefs in that file. */
interface WheelSchemeEngine {
  normalizeScheme: (raw: unknown) => WheelScheme;
  normalizeProgress: (scheme: WheelScheme, value: unknown) => WheelProgress;
  initialStats: (scheme: WheelScheme) => WheelStatValues;
  statValue: (scheme: WheelScheme, values: WheelStatValues, key: string) => number;
  visibleStats: (scheme: WheelScheme, values: WheelStatValues) => WheelVisibleStat[];
  visibleStatsText: (scheme: WheelScheme, values: WheelStatValues) => string;
  visibleChanges: (scheme: WheelScheme, before: WheelStatValues, after: WheelStatValues) => WheelStatChange[];
  visibleChangesText: (
    scheme: WheelScheme,
    before: WheelStatValues,
    after: WheelStatValues,
    withValues: boolean
  ) => string;
  evaluateFormula: (formula: unknown, scheme: WheelScheme, values: WheelStatValues) => number;
  formulaIssues: (scheme: WheelScheme, values: WheelStatValues) => WheelFormulaIssue[];
  optionWeight: (scheme: WheelScheme, option: WheelOption | null, values: WheelStatValues) => number;
  matchesConditions: (scheme: WheelScheme, conditions: WheelCondition[], values: WheelStatValues) => boolean;
  resolveNextWheelId: (
    scheme: WheelScheme,
    wheel: WheelDefinition | null,
    option: WheelOption | null,
    values: WheelStatValues
  ) => string;
  applySelection: (
    wheel: WheelDefinition | null,
    option: WheelOption | null,
    values: WheelStatValues,
    scheme: WheelScheme
  ) => WheelStatValues;
  availableOptions: (
    scheme: WheelScheme,
    wheel: WheelDefinition | null,
    progress: WheelProgress | null
  ) => WheelOptionRow[];
  chooseOption: (
    scheme: WheelScheme,
    wheel: WheelDefinition,
    progress: WheelProgress,
    random?: WheelRandom
  ) => WheelOption | null;
  createProgress: (scheme: WheelScheme, random?: WheelRandom) => WheelProgress;
  resolveAutomaticWheels: (scheme: WheelScheme, progress: unknown, random?: WheelRandom) => WheelAutomaticResult;
  commitSpin: (scheme: WheelScheme, progress: unknown, optionId: string, random?: WheelRandom) => WheelSpinResult;
  resolvePrompt: (scheme: WheelScheme, progress: WheelProgress, customInput: unknown) => string;
  buildBiographyInput: (scheme: WheelScheme, progress: WheelProgress, promptOverride?: unknown) => WheelBiographyInput;
  wheelById: (scheme: WheelScheme, id: string) => WheelDefinition | null;
  formatNumber: (value: unknown) => string;
  positiveWeight: (value: unknown, fallback: number) => number;
}
interface Window {
  YeyuWheelScheme: WheelSchemeEngine;
}
// The engine installs itself on window, or on globalThis outside a page.
declare var YeyuWheelScheme: WheelSchemeEngine;
