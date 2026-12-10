// Runs Risu regex, CBS, lorebook and history computations in a Worker, each under a timeout.
/**
 * The CBS snapshot a request carries into the Worker. Besides the fields read here it holds whatever the
 * CBS evaluator reads, passed through untouched.
 * @typedef {Record<string, unknown> & {
 *   chatVariables?: Record<string, unknown>,
 *   messages?: RisuRegexRuntimeSnapshotMessage[],
 * }} RisuRegexRuntimeCbsContext
 */
/** @typedef {{role: string, data: string}} RisuRegexRuntimeSnapshotMessage */
/**
 * @typedef {Object} RisuRegexRuntimeCallOptions
 * @property {AbortSignal | null} [signal]
 * @property {number} [timeoutMs]  Per computation; the runtime's default otherwise.
 */
/**
 * @typedef {Object} RisuRegexRuntimeOptions
 * @property {string} [assetRoot]  Where core/, vendor/ and workers/ are; next to this script by default.
 * @property {number} [defaultTimeoutMs]
 */
/**
 * @typedef {'RISU_REGEX_ENV' | 'RISU_REGEX_ASSET' | 'RISU_REGEX_DISPOSED' | 'RISU_REGEX_ABORTED'
 *   | 'RISU_REGEX_TIMEOUT' | 'RISU_REGEX_WORKER' | 'RISU_REGEX_CHANNEL' | 'RISU_REGEX_EXECUTION'} RisuRegexRuntimeErrorCode
 */
/**
 * What the Worker reports of an error it caught.
 * @typedef {{name: string, message: string, code: string}} RisuRegexRuntimeSerializedError
 */
/**
 * Where a batch timed out: the row it stopped at and the results of the rows before it.
 * @template R
 * @typedef {{index: number, results: R[]}} RisuRegexRuntimeTimeoutDetails
 */
/**
 * A RisuRegexRuntimeError. `details` holds the finished rows of a timed-out batch, or the error the Worker
 * reported.
 * @typedef {Error & {
 *   code: RisuRegexRuntimeErrorCode,
 *   details: RisuRegexRuntimeTimeoutDetails<unknown> | RisuRegexRuntimeSerializedError | null,
 * }} RisuRegexRuntimeFailure
 */
/**
 * A batch's row timeout, as its catch reads it once the code and details checks have passed.
 * @template R
 * @typedef {{details: RisuRegexRuntimeTimeoutDetails<R>}} RisuRegexRuntimeRowTimeout
 */
/** @typedef {{type: 'setChatVariable', name: string, value: string}} RisuRegexRuntimeVariableEffect */
/** @typedef {{type: 'inject', chatIndex: number, data: string, scriptIndex: number}} RisuRegexRuntimeInjectEffect */
/** @typedef {{type: 'emotion', name: string, asset?: unknown, scriptIndex: number}} RisuRegexRuntimeEmotionEffect */
/**
 * @typedef {RisuRegexRuntimeVariableEffect | RisuRegexRuntimeInjectEffect | RisuRegexRuntimeEmotionEffect}
 *   RisuRegexRuntimeEffect
 */
/**
 * @typedef {Object} RisuRegexRuntimeDiagnostic
 * @property {string} level
 * @property {string} code
 * @property {string} message
 * @property {number} [scriptIndex]
 * @property {{position: number} | null} [detail]
 */
/** @typedef {{effects: RisuRegexRuntimeEffect[], diagnostics: RisuRegexRuntimeDiagnostic[]}} RisuRegexRuntimeReport */
/** @typedef {{source: string, text: string, trace: RisuHistoryTraceRow[]}} RisuRegexRuntimeInputHistory */
/**
 * The host context of a regex run, beside its CBS snapshot.
 * @typedef {Object} RisuRegexRuntimeRunContext
 * @property {number} [chatIndex]
 * @property {string} [previousSameRole]
 * @property {unknown[]} [emotions]
 * @property {RisuRegexRuntimeCbsContext} [cbs]  The snapshot when the request carries none.
 */
/**
 * @typedef {Object} RisuRegexRuntimeRunFields
 * @property {string} data
 * @property {OpenRecord[]} scripts  The card's regex scripts.
 * @property {string} mode
 * @property {RisuRegexRuntimeRunContext} [context]
 * @property {RisuRegexRuntimeCbsContext} [cbsContext]
 */
/** @typedef {RisuRegexRuntimeRunFields & RisuRegexRuntimeCallOptions} RisuRegexRuntimeRunRequest */
/** @typedef {RisuRegexRuntimeCallOptions & {cbsContext?: RisuRegexRuntimeCbsContext}} RisuRegexRuntimeRunOptions */
/**
 * @typedef {RisuRegexRuntimeReport & {
 *   data: string,
 *   stopped: boolean,
 *   error?: undefined,
 *   template?: string,
 *   inputHistory?: RisuRegexRuntimeInputHistory,
 * }} RisuRegexRuntimeRunResult
 */
/** @typedef {{error: RisuRegexRuntimeSerializedError}} RisuRegexRuntimeRowFailure */
/** @typedef {RisuRegexRuntimeRunResult | RisuRegexRuntimeRowFailure} RisuRegexRuntimeRunRowResult */
/**
 * One row of a batch; `position` is merged into the CBS snapshot for that row.
 * @typedef {{data: string, chatIndex?: number, position?: Record<string, unknown>}} RisuRegexRuntimeBatchRow
 */
/**
 * @typedef {Object} RisuRegexRuntimeBatchFields
 * @property {RisuRegexRuntimeBatchRow[]} rows
 * @property {OpenRecord[]} scripts
 * @property {string} mode
 * @property {string} [firstMessage]  The previous same-role message of rows that have none before them.
 * @property {unknown[]} [emotions]
 * @property {RisuRegexRuntimeCbsContext} [cbsContext]
 * @property {boolean} [stopAtTimeout]  Reject on a row timeout instead of reporting it as that row's failure.
 */
/** @typedef {RisuRegexRuntimeBatchFields & RisuRegexRuntimeCallOptions} RisuRegexRuntimeBatchRequest */
/** @typedef {'test' | 'match' | 'split' | 'replace'} RisuRegexRuntimePrimitiveOperation */
/** @typedef {{test: boolean, match: string[] | null, split: string[], replace: string}} RisuRegexRuntimePrimitiveResults */
/**
 * An upstream replacement whose result format picks a capture group.
 * @typedef {{kind: string, resultFormat?: string, replacement?: string}} RisuRegexRuntimeReplacement
 */
/**
 * A primitive request object; a `replacement` object is taken as its `specification`.
 * @template {RisuRegexRuntimePrimitiveOperation} [O=RisuRegexRuntimePrimitiveOperation]
 * @typedef {RisuRegexRuntimeCallOptions & {
 *   operation: O,
 *   input: string,
 *   pattern: string,
 *   flags?: string,
 *   replacement?: string | RisuRegexRuntimeReplacement,
 *   specification?: RisuRegexRuntimeReplacement,
 * }} RisuRegexRuntimePrimitiveRequest
 */
/**
 * @typedef {{
 *   <O extends RisuRegexRuntimePrimitiveOperation>(
 *     request: RisuRegexRuntimePrimitiveRequest<O>
 *   ): Promise<RisuRegexRuntimePrimitiveResults[O]>,
 *   <O extends RisuRegexRuntimePrimitiveOperation>(
 *     operation: O,
 *     input: string,
 *     pattern: string,
 *     flags?: string,
 *     replacement?: string | RisuRegexRuntimeReplacement,
 *     options?: RisuRegexRuntimeCallOptions
 *   ): Promise<RisuRegexRuntimePrimitiveResults[O]>,
 * }} RisuRegexRuntimePrimitive
 */
/**
 * @typedef {{
 *   (request: RisuRegexRuntimeRunRequest): Promise<RisuRegexRuntimeRunResult>,
 *   (
 *     data: string,
 *     scripts: OpenRecord[],
 *     mode: string,
 *     context?: RisuRegexRuntimeRunContext,
 *     options?: RisuRegexRuntimeRunOptions
 *   ): Promise<RisuRegexRuntimeRunResult>,
 * }} RisuRegexRuntimeRun
 */
/** @typedef {{texts: string[], patterns: RegExp[]}} RisuRegexRuntimeTranslationInput */
/**
 * @typedef {RisuRegexRuntimeReport & {guarded: {source: string, slots: PureTranslationSlot[]}[]}}
 *   RisuRegexRuntimeTranslationResult
 */
/** @typedef {{text: string, earlier?: string}} RisuRegexRuntimeSpansInput */
/** @typedef {{start: number, end: number, earlierStart: number, earlierEnd: number}} RisuRegexRuntimeSpan */
/** @typedef {RisuRegexRuntimeReport & {spans: RisuRegexRuntimeSpan[] | null}} RisuRegexRuntimeSpansResult */
/**
 * A message whose rendered text a script edited: the edit is carried back onto its macro template.
 * @typedef {Object} RisuRegexRuntimeHistoryRow
 * @property {string} before  The rendered text.
 * @property {string} after  The edited text.
 * @property {RisuHistoryTraceRow[]} trace  How `source` rendered to `before`.
 * @property {string} source
 * @property {number | null} [from]  An offset in `source` to map onto the new template.
 */
/**
 * @typedef {RisuRegexRuntimeReport & {templates: {template: string, from: number | null}[]}}
 *   RisuRegexRuntimeHistoryResult
 */
/**
 * `text` is one rendered text, or one per text of a batch.
 * @template {string | string[]} T
 * @typedef {RisuRegexRuntimeReport & {text: T, branchTrace: unknown[], traces: RisuHistoryTraceRow[][]}}
 *   RisuRegexRuntimeCbsResult
 */
/**
 * A message rendered for display: its own snapshot fields, and the random draws to replay.
 * @typedef {{text: string, context?: Record<string, unknown>, randomValues?: number[]}} RisuRegexRuntimeDisplayRow
 */
/**
 * @typedef {Object} RisuRegexRuntimeDisplayResult
 * @property {string} text
 * @property {number[]} randomValues  Every draw the render made, replayed ones first.
 * @property {RisuRegexRuntimeInputHistory} inputHistory
 * @property {RisuRegexRuntimeDiagnostic[]} diagnostics
 * @property {boolean} clockDependent
 * @property {undefined} [error]
 */
/** @typedef {RisuRegexRuntimeDisplayResult | RisuRegexRuntimeRowFailure} RisuRegexRuntimeDisplayRowResult */
/**
 * The YeyuRisuLorebook.resolve options, without the callbacks the Worker supplies.
 * @typedef {Record<string, unknown>} RisuRegexRuntimeLoreInput
 */
/** @typedef {RisuRegexRuntimeReport & {lore: unknown}} RisuRegexRuntimeLoreResult */
/**
 * A request to the Worker, told apart by `type`; `_execute` adds the `id` the answers carry.
 * @typedef {RisuRegexRuntimeRunMessage | RisuRegexRuntimeBatchMessage | RisuRegexRuntimePrimitiveMessage
 *   | {type: 'protect-translation', input: RisuRegexRuntimeTranslationInput}
 *   | {type: 'visible-spans', text: string, earlier?: string, context: RisuRegexRuntimeCbsContext}
 *   | {type: 'history', rows: RisuRegexRuntimeHistoryRow[]}
 *   | {type: 'cbs', text: string, context: RisuRegexRuntimeCbsContext}
 *   | {type: 'cbs', texts: string[], context: RisuRegexRuntimeCbsContext}
 *   | {type: 'display-cbs', rows: RisuRegexRuntimeDisplayRow[], context: RisuRegexRuntimeCbsContext}
 *   | {type: 'lore', lore: RisuRegexRuntimeLoreInput, context: RisuRegexRuntimeCbsContext}
 * } RisuRegexRuntimeRequest
 */
/**
 * @typedef {Object} RisuRegexRuntimeRunMessage
 * @property {'run'} type
 * @property {string} data
 * @property {OpenRecord[]} scripts
 * @property {string} mode
 * @property {RisuRegexRuntimeRunContext} context
 * @property {RisuRegexRuntimeCbsContext} cbsContext
 */
/**
 * @typedef {Object} RisuRegexRuntimeBatchMessage
 * @property {'run-batch'} type
 * @property {RisuRegexRuntimeBatchRow[]} rows
 * @property {OpenRecord[]} scripts
 * @property {string} mode
 * @property {string} [firstMessage]
 * @property {unknown[]} emotions
 * @property {RisuRegexRuntimeCbsContext} cbsContext
 */
/**
 * @typedef {Object} RisuRegexRuntimePrimitiveMessage
 * @property {'primitive'} type
 * @property {RisuRegexRuntimePrimitiveOperation} operation
 * @property {string} input
 * @property {string} pattern
 * @property {string} [flags]
 * @property {string} [replacement]
 * @property {RisuRegexRuntimeReplacement} [specification]
 */
/**
 * What the Worker answers each request type with.
 * @typedef {{
 *   'run': RisuRegexRuntimeRunResult,
 *   'run-batch': RisuRegexRuntimeRunRowResult[],
 *   'primitive': RisuRegexRuntimePrimitiveResults[RisuRegexRuntimePrimitiveOperation],
 *   'protect-translation': RisuRegexRuntimeTranslationResult,
 *   'visible-spans': RisuRegexRuntimeSpansResult,
 *   'history': RisuRegexRuntimeHistoryResult,
 *   'cbs': RisuRegexRuntimeCbsResult<string>,
 *   'display-cbs': RisuRegexRuntimeDisplayRowResult[],
 *   'lore': RisuRegexRuntimeLoreResult,
 * }} RisuRegexRuntimeResults
 */
/**
 * @template {RisuRegexRuntimeRequest} M
 * @typedef {M extends {texts: string[]} ? RisuRegexRuntimeCbsResult<string[]> : RisuRegexRuntimeResults[M['type']]}
 *   RisuRegexRuntimeResultOf
 */
/**
 * A message from the Worker about request `id`. `started` opens a computation's timeout; in a batch it
 * carries the row's `index`, and each finished row comes back as a `rowResult` before the final `result`.
 * @typedef {{type: 'started', id: string, index?: number}
 *   | {type: 'rowResult', id: string, result: unknown}
 *   | {type: 'result', id: string, result: unknown}
 *   | {type: 'primitiveResult', id: string, value: unknown}
 *   | {type: 'error', id: string, error: RisuRegexRuntimeSerializedError}
 * } RisuRegexRuntimeResponse
 */
/** @typedef {{abort: (error?: Error) => void}} RisuRegexRuntimeActiveRun */
/**
 * A runtime with its own Worker, timeout default and running requests.
 * @typedef {Object} RisuRegexRuntimeEngine
 * @property {boolean} disposed
 * @property {RisuRegexRuntimeRun} run
 * @property {(request: RisuRegexRuntimeBatchRequest) => Promise<RisuRegexRuntimeRunRowResult[]>} runBatch
 *   One request for many rows of one mode, equivalent to a run per row in order.
 * @property {RisuRegexRuntimePrimitive} primitive
 * @property {(input: RisuRegexRuntimeTranslationInput, context?: unknown, options?: RisuRegexRuntimeCallOptions)
 *   => Promise<RisuRegexRuntimeTranslationResult>} protectTranslation
 * @property {(input: RisuRegexRuntimeSpansInput, context?: RisuRegexRuntimeCbsContext,
 *   options?: RisuRegexRuntimeCallOptions) => Promise<RisuRegexRuntimeSpansResult>} visibleSpans
 * @property {(rows: RisuRegexRuntimeHistoryRow[], options?: RisuRegexRuntimeCallOptions)
 *   => Promise<RisuRegexRuntimeHistoryResult>} retainHistory
 * @property {(text: string, context?: RisuRegexRuntimeCbsContext, options?: RisuRegexRuntimeCallOptions)
 *   => Promise<RisuRegexRuntimeCbsResult<string>>} evaluateCBS
 * @property {(texts: string[], context?: RisuRegexRuntimeCbsContext, options?: RisuRegexRuntimeCallOptions)
 *   => Promise<RisuRegexRuntimeCbsResult<string[]>>} evaluateCBSBatch
 * @property {(rows: RisuRegexRuntimeDisplayRow[], context?: RisuRegexRuntimeCbsContext,
 *   options?: RisuRegexRuntimeCallOptions) => Promise<RisuRegexRuntimeDisplayRowResult[]>} evaluateDisplayCBS
 * @property {(lore: RisuRegexRuntimeLoreInput, context?: RisuRegexRuntimeCbsContext,
 *   options?: RisuRegexRuntimeCallOptions) => Promise<RisuRegexRuntimeLoreResult>} resolveLorebook
 * @property {(input: string, pattern: string, flags?: string, options?: RisuRegexRuntimeCallOptions)
 *   => Promise<boolean>} test
 * @property {(input: string, pattern: string, flags?: string, options?: RisuRegexRuntimeCallOptions)
 *   => Promise<string[] | null>} match
 * @property {(input: string, pattern: string, flags?: string, options?: RisuRegexRuntimeCallOptions)
 *   => Promise<string[]>} split
 * @property {(input: string, pattern: string, flags: string | undefined,
 *   replacement: string | RisuRegexRuntimeReplacement | undefined, options?: RisuRegexRuntimeCallOptions)
 *   => Promise<string>} replace
 * @property {() => void} cancel  Ends every running request and the idle Worker.
 * @property {() => void} dispose  As cancel, and refuses later requests.
 */
/**
 * @typedef {Object} RisuRegexRuntimeApi
 * @property {new (options?: RisuRegexRuntimeOptions) => RisuRegexRuntimeEngine} Runtime
 * @property {new (code: RisuRegexRuntimeErrorCode, message?: string,
 *   details?: RisuRegexRuntimeFailure['details']) => RisuRegexRuntimeFailure} Error
 * @property {(options?: RisuRegexRuntimeOptions) => RisuRegexRuntimeEngine} createRuntime
 * @property {RisuRegexRuntimeEngine['run']} run
 * @property {RisuRegexRuntimeEngine['runBatch']} runBatch
 * @property {RisuRegexRuntimeEngine['primitive']} primitive
 * @property {RisuRegexRuntimeEngine['protectTranslation']} protectTranslation
 * @property {RisuRegexRuntimeEngine['visibleSpans']} visibleSpans
 * @property {RisuRegexRuntimeEngine['retainHistory']} retainHistory
 * @property {RisuRegexRuntimeEngine['evaluateCBS']} evaluateCBS
 * @property {RisuRegexRuntimeEngine['evaluateCBSBatch']} evaluateCBSBatch
 * @property {RisuRegexRuntimeEngine['evaluateDisplayCBS']} evaluateDisplayCBS
 * @property {RisuRegexRuntimeEngine['resolveLorebook']} resolveLorebook
 * @property {RisuRegexRuntimeEngine['test']} test
 * @property {RisuRegexRuntimeEngine['match']} match
 * @property {RisuRegexRuntimeEngine['split']} split
 * @property {RisuRegexRuntimeEngine['replace']} replace
 */
(function (root) {
  'use strict';

  var scriptUrl =
    typeof document !== 'undefined' && document.currentScript
      ? // This classic script is loaded by an HTML <script> element, never an SVG one.
        String(/** @type {HTMLScriptElement} */ (document.currentScript).src || '')
      : '';
  var ownPath = /core\/risu-regex-runtime\.js(?:\?.*)?$/;
  // Packaged builds merge this file into a bundle under js/, where the document-relative root is the same.
  var defaultAssetRoot = ownPath.test(scriptUrl) ? scriptUrl.replace(ownPath, '') : 'js/';
  /** @type {Promise<void> | null} */
  var assetPromise = null;
  var sequence = 0;
  /** @type {RisuRegexRuntime | null} */
  var singleton = null;

  /**
   * @param {RisuRegexRuntimeErrorCode} code
   * @param {string} [message]
   * @param {RisuRegexRuntimeFailure['details']} [details]
   */
  function RisuRegexRuntimeError(code, message, details) {
    this.name =
      code === 'RISU_REGEX_ABORTED'
        ? 'AbortError'
        : code === 'RISU_REGEX_TIMEOUT'
          ? 'TimeoutError'
          : 'RisuRegexRuntimeError';
    this.code = code;
    this.message = String(message || 'Risu 正则运行失败');
    this.details = details || null;
    if (Error.captureStackTrace) Error.captureStackTrace(this, RisuRegexRuntimeError);
  }
  RisuRegexRuntimeError.prototype = Object.create(Error.prototype);
  RisuRegexRuntimeError.prototype.constructor = RisuRegexRuntimeError;

  /**
   * @param {string} url
   * @param {() => boolean} ready  Whether what the script installs is there.
   * @returns {Promise<void>}
   */
  function loadScript(url, ready) {
    if (ready()) return Promise.resolve();
    if (typeof document === 'undefined')
      return Promise.reject(new RisuRegexRuntimeError('RISU_REGEX_ENV', 'Risu 正则控制器需要浏览器 Worker 环境'));
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = url;
      script.onload = function () {
        if (ready()) resolve();
        else reject(new RisuRegexRuntimeError('RISU_REGEX_ASSET', 'Risu 正则资源未导出预期接口'));
      };
      script.onerror = function () {
        reject(new RisuRegexRuntimeError('RISU_REGEX_ASSET', 'Risu 正则资源加载失败'));
      };
      document.head.appendChild(script);
    });
  }

  /** @param {string} [assetRoot] */
  function ensureAssets(assetRoot) {
    if (assetPromise) return assetPromise;
    var base = String(assetRoot || defaultAssetRoot);
    if (base && !/[\\/]$/.test(base)) base += '/';
    assetPromise = loadScript(base + 'core/risu-cbs.js', function () {
      return typeof root.YeyuRisuCBSInstaller === 'function';
    })
      .then(function () {
        return loadScript(base + 'core/risu-regex.js', function () {
          return typeof root.YeyuRisuRegexInstaller === 'function';
        });
      })
      .then(function () {
        return loadScript(base + 'core/risu-lorebook.js', function () {
          return typeof root.YeyuRisuLorebookInstaller === 'function';
        });
      })
      .then(function () {
        return loadScript(base + 'core/pure.js', function () {
          return !!root.YeyuPure && typeof root.YeyuPure.estTokens === 'function';
        });
      })
      .then(function () {
        return Promise.all([
          loadScript(base + 'vendor/jsdiff-9.0.0.js', function () {
            return typeof root.YeyuTextDiffInstaller === 'function';
          }),
          loadScript(base + 'core/risu-history.js', function () {
            return typeof root.YeyuRisuHistoryInstaller === 'function';
          }),
        ]);
      })
      .then(function () {
        return loadScript(base + 'workers/risu-regex-worker.js', function () {
          return typeof root.YeyuRisuRegexWorkerMain === 'function';
        });
      })
      .catch(function (error) {
        assetPromise = null;
        throw error;
      });
    return assetPromise;
  }

  function workerSource() {
    return (
      '(' +
      root.YeyuTextDiffInstaller.toString() +
      ')(self.YeyuTextDiff = {});\n(' +
      root.YeyuRisuHistoryInstaller.toString() +
      ')(self);\n(' +
      root.YeyuRisuCBSInstaller.toString() +
      ')(self);\n(' +
      root.YeyuRisuRegexInstaller.toString() +
      ')(self);\n(' +
      root.YeyuRisuLorebookInstaller.toString() +
      ')(self);\nself.YeyuRisuTokenize = ' +
      root.YeyuPure.estTokens.toString() +
      ';\nself.YeyuProtectTranslationMarkup = ' +
      root.YeyuPure.protectTranslationMarkup.toString() +
      ';\n(' +
      // ensureAssets has loaded the worker script before any Worker starts.
      /** @type {() => void} */ (root.YeyuRisuRegexWorkerMain).toString() +
      ')();'
    );
  }

  /** @param {RisuRegexRuntimeOptions} [options] */
  function RisuRegexRuntime(options) {
    options = options || {};
    this.assetRoot = options.assetRoot || defaultAssetRoot;
    this.defaultTimeoutMs = Number.isFinite(options.defaultTimeoutMs)
      ? Math.max(1, Number(options.defaultTimeoutMs))
      : 4000;
    /** @type {Set<RisuRegexRuntimeActiveRun>} */
    this.active = new Set();
    /** @type {{worker: Worker, url: string} | null} */
    this.idleWorker = null;
    this.disposed = false;
  }

  /**
   * Posts one request to a Worker and settles with the Worker's answer.
   * @template {RisuRegexRuntimeRequest} M
   * @param {M} message
   * @param {RisuRegexRuntimeCallOptions} [options]
   * @returns {Promise<RisuRegexRuntimeResultOf<M>>}
   */
  RisuRegexRuntime.prototype._execute = function (message, options) {
    var runtime = this;
    options = options || {};
    var signal = options.signal || null;
    if (runtime.disposed)
      return Promise.reject(new RisuRegexRuntimeError('RISU_REGEX_DISPOSED', 'Risu 正则运行时已释放'));
    if (signal && signal.aborted)
      return Promise.reject(new RisuRegexRuntimeError('RISU_REGEX_ABORTED', 'Risu 正则运行已取消'));
    return new Promise(function (resolve, reject) {
      var id = 'r' + ++sequence,
        url = /** @type {string | null} */ (null),
        worker = /** @type {Worker | null} */ (null),
        timer = /** @type {number | null} */ (null),
        settled = false,
        rowIndex = -1,
        rowResults = /** @type {unknown[]} */ ([]);
      var timeoutMs = Number.isFinite(options.timeoutMs)
        ? Math.max(1, Number(options.timeoutMs))
        : runtime.defaultTimeoutMs;
      /** @param {boolean} reuse */
      function cleanup(reuse) {
        // clearTimeout ignores null as it does undefined.
        clearTimeout(/** @type {number | undefined} */ (timer));
        if (signal) signal.removeEventListener('abort', abort);
        if (worker && reuse && !runtime.disposed && !runtime.idleWorker) {
          worker.onmessage = null;
          worker.onerror = null;
          // The object URL is set together with the Worker made from it.
          runtime.idleWorker = { worker: worker, url: /** @type {string} */ (url) };
        } else {
          if (worker) worker.terminate();
          if (url) URL.revokeObjectURL(url);
        }
        runtime.active.delete(entry);
      }
      /**
       * @param {unknown} error
       * @param {unknown} [value]  The Worker's answer, which has the shape its request type promises.
       */
      function finish(error, value) {
        if (settled) return;
        settled = true;
        cleanup(!error);
        if (error) reject(error);
        else resolve(/** @type {RisuRegexRuntimeResultOf<M>} */ (value));
      }
      function abort() {
        finish(new RisuRegexRuntimeError('RISU_REGEX_ABORTED', 'Risu 正则运行已取消'));
      }
      /** @type {RisuRegexRuntimeActiveRun} */
      var entry = {
        abort: function (error) {
          finish(error || new RisuRegexRuntimeError('RISU_REGEX_ABORTED', 'Risu 正则运行已取消'));
        },
      };
      runtime.active.add(entry);
      if (signal) signal.addEventListener('abort', abort, { once: true });
      ensureAssets(runtime.assetRoot)
        .then(function () {
          if (settled) return;
          if (runtime.idleWorker) {
            worker = runtime.idleWorker.worker;
            url = runtime.idleWorker.url;
            runtime.idleWorker = null;
          } else {
            url = URL.createObjectURL(new Blob([workerSource()], { type: 'text/javascript' }));
            try {
              worker = new Worker(url);
            } catch {
              finish(new RisuRegexRuntimeError('RISU_REGEX_WORKER', 'Risu 正则 Worker 启动失败'));
              return;
            }
          }
          worker.onmessage = function (event) {
            // An empty message fails the id check.
            /** @type {RisuRegexRuntimeResponse} */
            var response = (event && event.data) || {};
            if (response.id !== id) {
              finish(new RisuRegexRuntimeError('RISU_REGEX_CHANNEL', 'Risu 正则 Worker 返回了无法关联的消息'));
              return;
            }
            if (response.type === 'rowResult') {
              clearTimeout(/** @type {number | undefined} */ (timer));
              timer = null;
              rowResults.push(response.result);
              return;
            }
            if (response.type === 'started') {
              if (Number.isInteger(response.index)) {
                rowIndex = /** @type {number} */ (response.index);
                clearTimeout(/** @type {number | undefined} */ (timer));
                timer = null;
              }
              if (timer === null)
                timer = setTimeout(function () {
                  finish(
                    new RisuRegexRuntimeError(
                      'RISU_REGEX_TIMEOUT',
                      'Risu 正则计算超时并已终止',
                      rowIndex < 0 ? null : { index: rowIndex, results: rowResults }
                    )
                  );
                }, timeoutMs);
            } else if (response.type === 'result') finish(null, response.result);
            else if (response.type === 'primitiveResult') finish(null, response.value);
            else {
              var detail = response.error && typeof response.error === 'object' ? response.error : null;
              finish(
                new RisuRegexRuntimeError(
                  'RISU_REGEX_EXECUTION',
                  detail && detail.name === 'SyntaxError'
                    ? 'Risu 正则表达式无效'
                    : (detail && detail.message) || 'Risu 正则运行失败',
                  detail
                )
              );
            }
          };
          worker.onerror = function () {
            finish(new RisuRegexRuntimeError('RISU_REGEX_WORKER', 'Risu 正则 Worker 运行失败'));
          };
          try {
            worker.postMessage(Object.assign({}, message, { id: id }));
          } catch {
            finish(new RisuRegexRuntimeError('RISU_REGEX_CHANNEL', 'Risu 正则请求包含不可传输的数据'));
          }
        })
        .catch(function (error) {
          finish(error);
        });
    });
  };

  /**
   * @param {string | RisuRegexRuntimeRunRequest} data  Or, as the only argument, the whole request.
   * @param {OpenRecord[]} [scripts]
   * @param {string} [mode]
   * @param {RisuRegexRuntimeRunContext} [context]
   * @param {RisuRegexRuntimeRunOptions} [options]
   * @returns {Promise<RisuRegexRuntimeRunResult>}
   */
  RisuRegexRuntime.prototype.run = function (data, scripts, mode, context, options) {
    /** @type {RisuRegexRuntimeRunRequest} */
    var request;
    if (arguments.length === 1 && data && typeof data === 'object') {
      request = data;
      options = request;
    } else {
      options = options || {};
      // A positional call passes the data, scripts and mode itself.
      request = /** @type {RisuRegexRuntimeRunRequest} */ ({
        data: data,
        scripts: scripts,
        mode: mode,
        context: context,
        cbsContext: options.cbsContext,
      });
    }
    return this._execute(
      {
        type: 'run',
        data: request.data,
        scripts: request.scripts,
        mode: request.mode,
        context: request.context || {},
        cbsContext: request.cbsContext || (request.context && request.context.cbs) || {},
      },
      options
    );
  };

  /**
   * The snapshot the rows after `finished` start from: what the successful ones wrote and injected.
   * @param {RisuRegexRuntimeCbsContext} context
   * @param {RisuRegexRuntimeRunRowResult[]} finished
   * @returns {RisuRegexRuntimeCbsContext}
   */
  function carryRowEffects(context, finished) {
    var variables = Object.assign({}, context.chatVariables),
      messages = Array.isArray(context.messages)
        ? context.messages.map(function (row) {
            return Object.assign({}, row);
          })
        : context.messages;
    finished.forEach(function (result) {
      if (!result || result.error || result.stopped) return;
      (result.effects || []).forEach(function (effect) {
        if (effect.type === 'setChatVariable') variables[effect.name] = effect.value;
        else if (effect.type === 'inject' && Array.isArray(messages) && messages[effect.chatIndex])
          messages[effect.chatIndex].data = effect.data;
      });
    });
    return Object.assign({}, context, { chatVariables: variables, messages: messages });
  }
  // One request for many rows of one mode, equivalent to a single run per row in order: the Worker
  // applies earlier rows' variable writes and injections before later rows. Each row has its own
  // computation timeout. A row that throws, stops or times out comes back as that row's result
  // (`error` or `stopped`); after a timeout the remaining rows continue in a fresh Worker from what
  // the finished rows left behind. With `stopAtTimeout` a timeout rejects the whole request instead.
  /** @type {RisuRegexRuntimeEngine['runBatch']} */
  RisuRegexRuntime.prototype.runBatch = async function (request) {
    var rows = request.rows || [],
      context = request.cbsContext || {},
      results = /** @type {RisuRegexRuntimeRunRowResult[]} */ ([]),
      offset = 0;
    while (offset < rows.length) {
      try {
        var batch = await this._execute(
          {
            type: 'run-batch',
            rows: rows.slice(offset),
            scripts: request.scripts,
            mode: request.mode,
            firstMessage: request.firstMessage,
            emotions: request.emotions || [],
            cbsContext: context,
          },
          request
        );
        return results.concat(batch);
      } catch (error) {
        // _execute rejects with a RisuRegexRuntimeError; a timeout past the checks below carries the index
        // of the row that timed out and the results of the rows before it.
        if (
          request.stopAtTimeout ||
          /** @type {RisuRegexRuntimeFailure} */ (error).code !== 'RISU_REGEX_TIMEOUT' ||
          !(/** @type {RisuRegexRuntimeFailure} */ (error).details) ||
          /** @type {RisuRegexRuntimeRowTimeout<RisuRegexRuntimeRunRowResult>} */ (error).details.index < 0
        )
          throw error;
        results = results.concat(
          /** @type {RisuRegexRuntimeRowTimeout<RisuRegexRuntimeRunRowResult>} */ (error).details.results,
          [
            {
              error: {
                name: /** @type {RisuRegexRuntimeFailure} */ (error).name,
                code: /** @type {RisuRegexRuntimeFailure} */ (error).code,
                message: /** @type {RisuRegexRuntimeFailure} */ (error).message,
              },
            },
          ]
        );
        context = carryRowEffects(
          context,
          /** @type {RisuRegexRuntimeRowTimeout<RisuRegexRuntimeRunRowResult>} */ (error).details.results
        );
        offset += /** @type {RisuRegexRuntimeRowTimeout<RisuRegexRuntimeRunRowResult>} */ (error).details.index + 1;
      }
    }
    return results;
  };

  /**
   * @template {RisuRegexRuntimePrimitiveOperation} O
   * @param {O | RisuRegexRuntimePrimitiveRequest<O>} operation  Or, as the only argument, the whole request.
   * @param {string} [input]
   * @param {string} [pattern]
   * @param {string} [flags]
   * @param {string | RisuRegexRuntimeReplacement} [replacement]
   * @param {RisuRegexRuntimeCallOptions} [options]
   * @returns {Promise<RisuRegexRuntimePrimitiveResults[O]>}
   */
  RisuRegexRuntime.prototype.primitive = function (operation, input, pattern, flags, replacement, options) {
    /** @type {RisuRegexRuntimePrimitiveRequest} */
    var request;
    if (arguments.length === 1 && operation && typeof operation === 'object') {
      request = operation;
      options = request;
    } else {
      // A positional call passes the operation and its operands itself.
      request = /** @type {RisuRegexRuntimePrimitiveRequest<O>} */ ({
        operation: operation,
        input: input,
        pattern: pattern,
        flags: flags,
        replacement: replacement,
      });
      options = options || {};
    }
    // The Worker answers each operation with that operation's result.
    return /** @type {Promise<RisuRegexRuntimePrimitiveResults[O]>} */ (this._execute(
      {
        type: 'primitive',
        operation: request.operation,
        input: request.input,
        pattern: request.pattern,
        flags: request.flags,
        replacement: request.replacement && typeof request.replacement === 'object' ? undefined : request.replacement,
        specification:
          request.specification ||
          (request.replacement && typeof request.replacement === 'object' ? request.replacement : undefined),
      },
      options
    ));
  };

  /** @type {RisuRegexRuntimeEngine['protectTranslation']} */
  RisuRegexRuntime.prototype.protectTranslation = function (input, context, options) {
    return this._execute({ type: 'protect-translation', input: input }, options);
  };
  /** @type {RisuRegexRuntimeEngine['visibleSpans']} */
  RisuRegexRuntime.prototype.visibleSpans = function (input, context, options) {
    return this._execute(
      { type: 'visible-spans', text: input.text, earlier: input.earlier, context: context || {} },
      options
    );
  };
  /** @type {RisuRegexRuntimeEngine['retainHistory']} */
  RisuRegexRuntime.prototype.retainHistory = function (rows, options) {
    return this._execute({ type: 'history', rows: rows }, options);
  };
  /** @type {RisuRegexRuntimeEngine['evaluateCBS']} */
  RisuRegexRuntime.prototype.evaluateCBS = function (text, context, options) {
    return this._execute({ type: 'cbs', text: text, context: context || {} }, options);
  };
  /** @type {RisuRegexRuntimeEngine['evaluateCBSBatch']} */
  RisuRegexRuntime.prototype.evaluateCBSBatch = function (texts, context, options) {
    return this._execute({ type: 'cbs', texts: texts, context: context || {} }, options);
  };
  /** @type {RisuRegexRuntimeEngine['evaluateDisplayCBS']} */
  RisuRegexRuntime.prototype.evaluateDisplayCBS = async function (rows, context, options) {
    var results = /** @type {RisuRegexRuntimeDisplayRowResult[]} */ ([]),
      offset = 0;
    while (offset < rows.length) {
      try {
        var batch = await this._execute(
          { type: 'display-cbs', rows: rows.slice(offset), context: context || {} },
          options
        );
        return results.concat(batch);
      } catch (error) {
        // As in runBatch: past these checks the error is a row timeout with its details.
        if (
          /** @type {RisuRegexRuntimeFailure} */ (error).code !== 'RISU_REGEX_TIMEOUT' ||
          !(/** @type {RisuRegexRuntimeFailure} */ (error).details) ||
          /** @type {RisuRegexRuntimeRowTimeout<RisuRegexRuntimeDisplayRowResult>} */ (error).details.index < 0
        )
          throw error;
        // Each row is independent. Terminate the failed computation and retain explicit failure
        // evidence for it; the remaining messages run in a fresh Worker with the same snapshot.
        results = results.concat(
          /** @type {RisuRegexRuntimeRowTimeout<RisuRegexRuntimeDisplayRowResult>} */ (error).details.results,
          [
            {
              error: {
                name: /** @type {RisuRegexRuntimeFailure} */ (error).name,
                code: /** @type {RisuRegexRuntimeFailure} */ (error).code,
                message: /** @type {RisuRegexRuntimeFailure} */ (error).message,
              },
            },
          ]
        );
        offset += /** @type {RisuRegexRuntimeRowTimeout<RisuRegexRuntimeDisplayRowResult>} */ (error).details.index + 1;
      }
    }
    return results;
  };
  /** @type {RisuRegexRuntimeEngine['resolveLorebook']} */
  RisuRegexRuntime.prototype.resolveLorebook = function (lore, context, options) {
    return this._execute({ type: 'lore', lore: lore, context: context || {} }, options);
  };

  /** @type {RisuRegexRuntimeEngine['test']} */
  RisuRegexRuntime.prototype.test = function (input, pattern, flags, options) {
    return this.primitive('test', input, pattern, flags, undefined, options);
  };
  /** @type {RisuRegexRuntimeEngine['match']} */
  RisuRegexRuntime.prototype.match = function (input, pattern, flags, options) {
    return this.primitive('match', input, pattern, flags, undefined, options);
  };
  /** @type {RisuRegexRuntimeEngine['split']} */
  RisuRegexRuntime.prototype.split = function (input, pattern, flags, options) {
    return this.primitive('split', input, pattern, flags, undefined, options);
  };
  /** @type {RisuRegexRuntimeEngine['replace']} */
  RisuRegexRuntime.prototype.replace = function (input, pattern, flags, replacement, options) {
    return this.primitive('replace', input, pattern, flags, replacement, options);
  };
  RisuRegexRuntime.prototype.cancel = function () {
    if (this.idleWorker) {
      this.idleWorker.worker.terminate();
      URL.revokeObjectURL(this.idleWorker.url);
      this.idleWorker = null;
    }
    this.active.forEach(function (entry) {
      entry.abort();
    });
  };
  RisuRegexRuntime.prototype.dispose = function () {
    this.disposed = true;
    if (this.idleWorker) {
      this.idleWorker.worker.terminate();
      URL.revokeObjectURL(this.idleWorker.url);
      this.idleWorker = null;
    }
    var error = new RisuRegexRuntimeError('RISU_REGEX_DISPOSED', 'Risu 正则运行时已释放');
    this.active.forEach(function (entry) {
      entry.abort(error);
    });
  };

  function defaultRuntime() {
    if (!singleton || singleton.disposed) singleton = new RisuRegexRuntime();
    return singleton;
  }

  root.YeyuRisuRegexRuntime = Object.freeze({
    Runtime: RisuRegexRuntime,
    Error: RisuRegexRuntimeError,
    /** @param {RisuRegexRuntimeOptions} [options] */
    createRuntime: function (options) {
      return new RisuRegexRuntime(options);
    },
    // Each method below forwards its own arguments to the same method of the default runtime; the
    // API type gives the calls their signatures.
    run: function () {
      return defaultRuntime().run.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['run']>} */ (/** @type {unknown} */ (arguments))
      );
    },
    runBatch: function () {
      return defaultRuntime().runBatch.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['runBatch']>} */ (/** @type {unknown} */ (arguments))
      );
    },
    primitive: function () {
      return defaultRuntime().primitive.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['primitive']>} */ (/** @type {unknown} */ (arguments))
      );
    },
    protectTranslation: function () {
      return defaultRuntime().protectTranslation.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['protectTranslation']>} */ (/** @type {unknown} */ (arguments))
      );
    },
    visibleSpans: function () {
      return defaultRuntime().visibleSpans.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['visibleSpans']>} */ (/** @type {unknown} */ (arguments))
      );
    },
    retainHistory: function () {
      return defaultRuntime().retainHistory.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['retainHistory']>} */ (/** @type {unknown} */ (arguments))
      );
    },
    evaluateCBS: function () {
      return defaultRuntime().evaluateCBS.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['evaluateCBS']>} */ (/** @type {unknown} */ (arguments))
      );
    },
    evaluateCBSBatch: function () {
      return defaultRuntime().evaluateCBSBatch.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['evaluateCBSBatch']>} */ (/** @type {unknown} */ (arguments))
      );
    },
    evaluateDisplayCBS: function () {
      return defaultRuntime().evaluateDisplayCBS.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['evaluateDisplayCBS']>} */ (/** @type {unknown} */ (arguments))
      );
    },
    resolveLorebook: function () {
      return defaultRuntime().resolveLorebook.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['resolveLorebook']>} */ (/** @type {unknown} */ (arguments))
      );
    },
    test: function () {
      return defaultRuntime().test.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['test']>} */ (/** @type {unknown} */ (arguments))
      );
    },
    match: function () {
      return defaultRuntime().match.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['match']>} */ (/** @type {unknown} */ (arguments))
      );
    },
    split: function () {
      return defaultRuntime().split.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['split']>} */ (/** @type {unknown} */ (arguments))
      );
    },
    replace: function () {
      return defaultRuntime().replace.apply(
        defaultRuntime(),
        /** @type {Parameters<RisuRegexRuntime['replace']>} */ (/** @type {unknown} */ (arguments))
      );
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
