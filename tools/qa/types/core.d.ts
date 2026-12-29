// Globals of the core modules that the type-checked core scripts read or install. Their types are JSDoc
// typedefs in the scripts that own them. The scripts reach these through `window` or `globalThis`, whose
// common type is `typeof globalThis`, so they are global vars rather than `Window` members.

/** Present only while the repository scripts load; repository.js removes it. */
declare var YeyuRepositoryModules: RepoModules | undefined;
declare var YeyuRepository: RepoApi;
/** Written into the page by the tavern service, read and removed by core/tavern.js. */
declare var __tavern: TavernAccess | undefined;
declare var YeyuTavern: TavernApi;
declare var YeyuVectorRetrieval: VectorApi;
declare var YeyuCharx: CharxApi;

/** V8's stack capture (Chromium WebView); absent on other engines, so callers test for it first. */
interface ErrorConstructor {
  captureStackTrace?(targetObject: object, constructorOpt?: Function): void;
}

declare var YeyuPure: PureApi;

// The Risu scripts. risu-command.js, risu-regex.js and risu-module.js assign a guarded module.exports, so
// TypeScript reads them as CommonJS modules whose typedefs are module-scoped: their APIs come through
// import types.
declare var YeyuRisuHistory: RisuHistoryApi;
declare var YeyuRisuRegex: import('../../../app/src/main/assets/js/core/risu-regex.js').RisuRegexApi;
declare var YeyuRisuRegexRuntime: RisuRegexRuntimeApi;
declare var YeyuRisuModule: import('../../../app/src/main/assets/js/core/risu-module.js').RisuModuleApi;
declare var YeyuRisuCommand: import('../../../app/src/main/assets/js/core/risu-command.js').RisuCommandApi;
declare var YeyuRisuLorebook: RisuLorebookApi;
declare var YeyuRisuLua: RisuLuaApi;
declare var YeyuRisuTrigger: import('../../../app/src/main/assets/js/core/risu-trigger.js').RisuTriggerApi;
// Installers whose source the regex Worker is serialized from; each installs its API on the global object
// it is given.
declare var YeyuRisuHistoryInstaller: (g: typeof globalThis) => void;
declare var YeyuRisuRegexInstaller: (g: typeof globalThis) => void;
declare var YeyuRisuLorebookInstaller: (root: typeof globalThis) => void;

/** core/risu-cbs.js; its installer is also serialized into the regex and Lua Workers. */
declare var YeyuRisuCBSInstaller: typeof installYeyuRisuCBS;
declare var YeyuRisuCBS: RisuCBSApi;

// Scripts outside the type check, typed only as far as the checked scripts use them.
/** A jsdiff change (js/vendor/jsdiff-9.0.0.js). */
interface RisuHistoryTextDiffChange {
  value: string;
  added: boolean;
  removed: boolean;
}
/** js/vendor/jsdiff-9.0.0.js, as far as the Risu scripts use it. */
declare var YeyuTextDiff: {
  diffChars(oldStr: string, newStr: string): RisuHistoryTextDiffChange[];
  /** Undefined past the edit length. */
  diffChars(oldStr: string, newStr: string, options: { maxEditLength: number }): RisuHistoryTextDiffChange[] | undefined;
};
/** The jsdiff UMD factory, which fills the exports object it is given. */
declare var YeyuTextDiffInstaller: (exports: object) => void;
/** vendor/rpack-map.js on the page; Node loads it through require instead. */
declare var YeyuRisuRPackMap: Uint8Array<ArrayBuffer> | undefined;
/** The Node process object; present only under Node (tests and probes). */
declare var process: { versions?: { node?: unknown } } | undefined;
/** CommonJS require; present only under Node (tests and probes). */
declare var require: ((id: string) => unknown) | undefined;
// Loaded on demand by their runtimes, so absent until then.
/** workers/risu-regex-worker.js */
declare var YeyuRisuRegexWorkerMain: (() => void) | undefined;
/** risu-lua-worker.js: the worker body, serialized into the Lua Blob worker. */
declare var YeyuRisuLuaWorkerMain: (() => void) | undefined;
/** vendor/wasmoon-1.16.0.js: the wasmoon UMD, serialized into the worker and called with the worker global as `this`. */
declare var __yeyuWasmoonModule: (() => void) | undefined;
/** vendor/wasmoon-1.16.0-glue.js: the wasmoon WebAssembly binary. */
declare var __yeyuWasmoonGlueBase64: string | undefined;
/** vendor/rxi-json-0.1.2.js: the Lua JSON module upstream mounts for scripts. */
declare var __yeyuLuaJsonSource: string | undefined;

// Worker scope: importScripts is native there, and risu-lua.js and risu-regex-runtime.js serialize the others in
// front of the Worker bodies.
declare function importScripts(...urls: string[]): void;
/** vendor/wasmoon-1.16.0.js in the Lua Worker, as far as risu-lua-worker.js uses it. */
declare var wasmoon: { LuaFactory: new (customWasmUri?: string) => WasmoonLuaFactory };
interface WasmoonLuaFactory {
  createEngine(options?: { injectObjects?: boolean; enableProxy?: boolean }): Promise<WasmoonLuaEngine>;
  mountFile(path: string, content: string): Promise<void>;
}
interface WasmoonLuaEngine {
  global: WasmoonLuaGlobal;
  doString(script: string): Promise<unknown>;
}
interface WasmoonLuaGlobal {
  /** A Lua global as wasmoon converts it; nil is undefined. */
  get(name: string): unknown;
  set(name: string, value: unknown): void;
  close(): void;
}
/** YeyuPure.estTokens in the regex Worker. */
declare var YeyuRisuTokenize: PureApi['estTokens'];
/** YeyuPure.protectTranslationMarkup in the regex Worker. */
declare var YeyuProtectTranslationMarkup: PureApi['protectTranslationMarkup'];
/**
 * vendor/mvu-worker-vendor-source-1.0.0.js, which 52-mvu-runtime.js serializes in front of the MVU Worker body
 * (52-mvu-body.js), as far as that body uses it. The page's lazy vendor (73-card-frontend.js) adds the YAML functions.
 */
declare var YeyuMvuVendor: { z: unknown; _: unknown };
