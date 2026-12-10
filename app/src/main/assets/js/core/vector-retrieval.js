// Embedding requests and cosine retrieval over cached vectors.
/**
 * Embedding settings as stored; normalizedConfig cleans them into a VectorConfig.
 * @typedef {{apiUrl?: unknown, apiKey?: unknown, model?: unknown, dimensions?: unknown}} VectorConfigInput
 */
/**
 * An OpenAI-compatible embeddings route.
 * @typedef {Object} VectorConfig
 * @property {string} apiUrl  Without a trailing slash.
 * @property {string} apiKey
 * @property {string} model
 * @property {number} dimensions  0 leaves the size to the model.
 */
/** @typedef {{id?: unknown, vector?: number[] | null}} VectorCandidate */
/** @typedef {{limit?: number, minScore?: number}} VectorMatchOptions */
/**
 * @typedef {Object} VectorMatch
 * @property {string} id
 * @property {number} score
 */
/**
 * @typedef {Object} VectorRequestOptions
 * @property {typeof fetch} [fetch]
 * @property {AbortController | null} [controller]
 * @property {number} [timeoutMs]
 */
/**
 * A row of the embeddings response body.
 * @typedef {{index?: unknown, embedding?: unknown} | null} VectorEmbeddingRow
 */
/**
 * Where prepareRetrieval keeps vectors between runs.
 * @typedef {Object} VectorCache
 * @property {(keys: string[]) => Promise<RepoVectorRecord[]>} [getMany]
 * @property {(records: RepoVectorRecord[]) => Promise<unknown>} [putMany]
 */
/**
 * A retrieval group: its own query text (else options.query) and how many matches it takes.
 * @typedef {VectorMatchOptions & {query?: string | null}} VectorGroup
 */
/**
 * @typedef {Object} VectorPrepareFields
 * @property {string} [query]
 * @property {VectorConfigInput} [config]
 * @property {Record<string, VectorGroup>} [groups]
 * @property {({id?: unknown, group?: unknown, text?: unknown} | null)[]} [candidates]
 * @property {VectorCache} [cache]
 */
/** @typedef {VectorRequestOptions & VectorPrepareFields} VectorPrepareOptions */
/**
 * @typedef {Object} VectorRetrieval
 * @property {Record<string, VectorMatch[]>} hits  Matches of each group.
 * @property {string} fingerprint  Changes with the route, the query texts or the hits.
 * @property {string} routeIdentity
 */
/**
 * @typedef {Object} VectorApi
 * @property {(value: VectorConfigInput | null | undefined) => VectorConfig} normalizedConfig
 * @property {(left: number[] | null | undefined, right: number[] | null | undefined) => number} cosineSimilarity
 * @property {(queryVector: number[] | null | undefined, candidates: (VectorCandidate | null)[] | null | undefined, options?: VectorMatchOptions) => VectorMatch[]} topMatches
 * @property {(config: VectorConfig) => string} routeIdentity
 * @property {(text: unknown, config: VectorConfig) => string} vectorCacheKey
 * @property {(texts: string[], config: VectorConfig, options?: VectorRequestOptions) => Promise<number[][]>} requestEmbeddings
 * @property {(options?: VectorPrepareOptions) => Promise<VectorRetrieval>} prepareRetrieval
 */
(function (g) {
  'use strict';
  /**
   * @param {unknown} value
   * @returns {number[] | null}
   */
  function normalizedVector(value) {
    if (!Array.isArray(value) || !value.length) return null;
    var result = value.map(Number);
    return result.every(Number.isFinite) ? result : null;
  }
  /** @type {VectorApi['cosineSimilarity']} */
  function cosineSimilarity(left, right) {
    left = normalizedVector(left);
    right = normalizedVector(right);
    if (!left || !right || left.length !== right.length) return 0;
    var dot = 0,
      leftNorm = 0,
      rightNorm = 0;
    for (var index = 0; index < left.length; index++) {
      dot += left[index] * right[index];
      leftNorm += left[index] * left[index];
      rightNorm += right[index] * right[index];
    }
    if (!leftNorm || !rightNorm) return 0;
    return Math.max(-1, Math.min(1, dot / Math.sqrt(leftNorm * rightNorm)));
  }
  /** @type {VectorApi['topMatches']} */
  function topMatches(queryVector, candidates, options) {
    options = options || {};
    var limit = Math.max(0, Math.floor(Number(options.limit) || 0)),
      minimum = Number(options.minScore);
    if (!Number.isFinite(minimum)) minimum = 0;
    if (!limit) return [];
    return (Array.isArray(candidates) ? candidates : [])
      .map(function (candidate, index) {
        return {
          id: String((candidate && candidate.id) || ''),
          score: cosineSimilarity(queryVector, candidate && candidate.vector),
          index: index,
        };
      })
      .filter(function (row) {
        return row.id && row.score >= minimum;
      })
      .sort(function (a, b) {
        return b.score - a.score || a.index - b.index;
      })
      .slice(0, limit)
      .map(function (row) {
        return { id: row.id, score: Number(row.score.toFixed(8)) };
      });
  }
  /** @type {VectorApi['normalizedConfig']} */
  function normalizedConfig(value) {
    value = value && typeof value === 'object' ? value : {};
    var dimensions = Number(value.dimensions);
    return {
      apiUrl: String(value.apiUrl || '')
        .trim()
        .replace(/\/+$/, ''),
      apiKey: String(value.apiKey || ''),
      model: String(value.model || '').trim(),
      dimensions: Number.isInteger(dimensions) && dimensions > 0 ? dimensions : 0,
    };
  }
  /** @type {VectorApi['routeIdentity']} */
  function routeIdentity(config) {
    config = normalizedConfig(config);
    return JSON.stringify([config.apiUrl, config.model, config.dimensions || 'default']);
  }
  /** @type {VectorApi['vectorCacheKey']} */
  function vectorCacheKey(text, config) {
    return 'vector_v2:' + JSON.stringify([routeIdentity(config), String(text == null ? '' : text)]);
  }
  /** @type {VectorApi['requestEmbeddings']} */
  async function requestEmbeddings(texts, config, options) {
    config = normalizedConfig(config);
    options = options || {};
    var fetcher = options.fetch || g.fetch;
    if (!config.apiUrl || !config.apiKey || !config.model) throw new Error('嵌入设置不完整');
    if (typeof fetcher !== 'function') throw new Error('当前环境无法请求嵌入接口');
    var controller = options.controller || (typeof g.AbortController === 'function' ? new g.AbortController() : null),
      timer = 0,
      timeoutMs = Math.max(0, Number(options.timeoutMs) || 0),
      /** @type {{model: string, input: string[], dimensions?: number}} */
      body = { model: config.model, input: texts };
    if (config.dimensions) body.dimensions = config.dimensions;
    if (controller && timeoutMs && typeof g.setTimeout === 'function')
      timer = g.setTimeout(function () {
        /** @type {AbortController} */ (controller).abort();
      }, timeoutMs);
    try {
      var response = await fetcher(config.apiUrl + '/embeddings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + config.apiKey },
        body: JSON.stringify(body),
        signal: controller && controller.signal,
      });
      if (!response || !response.ok) {
        var detail = '';
        try {
          detail = String(await response.text());
        } catch {
          // Body unreadable: report the status alone.
        }
        /** @type {Error & {status?: number}} */
        var error = new Error(
          '嵌入接口返回错误' +
            (response && response.status ? ' ' + response.status : '') +
            (detail ? ': ' + detail.slice(0, 300) : '')
        );
        error.status = Number(response && response.status) || 0;
        throw error;
      }
      // The JSON body of the embeddings response.
      /** @type {OpenRecord} */
      var payload = await response.json(),
        /** @type {VectorEmbeddingRow[]} */
        rows = Array.isArray(payload && payload.data) ? payload.data : [],
        /** @type {number[][]} */
        ordered = new Array(texts.length),
        /** @type {boolean[]} */
        assigned = new Array(texts.length).fill(false),
        invalid = false;
      rows.forEach(function (row, index) {
        // A row without an index, or with a null one, takes its position; a row that is not an object fails
        // the vector check below.
        var stated = row && typeof row === 'object' && row.index != null ? Number(row.index) : Number.NaN,
          at = Number.isInteger(stated) ? stated : index,
          vector = normalizedVector(row && row.embedding);
        if (at < 0 || at >= ordered.length || assigned[at] || !vector) {
          invalid = true;
          return;
        }
        ordered[at] = vector;
        assigned[at] = true;
      });
      if (
        invalid ||
        rows.length !== ordered.length ||
        assigned.some(function (value) {
          return !value;
        })
      )
        throw new Error('嵌入接口返回的数据不完整');
      var size = ordered[0] && ordered[0].length;
      if (
        !size ||
        ordered.some(function (vector) {
          return vector.length !== size;
        })
      )
        throw new Error('嵌入接口返回的向量维度不一致');
      return ordered;
    } finally {
      if (timer && typeof g.clearTimeout === 'function') g.clearTimeout(timer);
    }
  }
  var EMBEDDING_BATCH_SIZE = 64;
  /** @type {VectorApi['prepareRetrieval']} */
  async function prepareRetrieval(options) {
    // Each group may carry its own query text; groups without one share options.query.
    // Only groups with a non-empty query are embedded, and identical query texts are embedded once.
    options = options || {};
    var query = String(options.query || '').trim(),
      config = normalizedConfig(options.config),
      /** @type {Record<string, VectorGroup>} */
      groups = options.groups && typeof options.groups === 'object' ? options.groups : {},
      /** @type {(group: string) => string} */
      queryFor = function (group) {
        var row = groups[group] || {};
        return String(row.query == null ? query : row.query).trim();
      },
      activeGroups = Object.keys(groups).filter(function (group) {
        return !!queryFor(group);
      }),
      candidates = (Array.isArray(options.candidates) ? options.candidates : [])
        .map(function (row) {
          return {
            id: String((row && row.id) || ''),
            group: String((row && row.group) || ''),
            text: String((row && row.text) || '').trim(),
          };
        })
        .filter(function (row) {
          return row.id && row.text && activeGroups.indexOf(row.group) >= 0;
        }),
      /** @type {string[]} */
      queryTexts = [],
      /** @type {Record<string, number>} */
      queryAt = Object.create(null);
    activeGroups.forEach(function (group) {
      var text = queryFor(group);
      if (!(text in queryAt)) {
        queryAt[text] = queryTexts.length;
        queryTexts.push(text);
      }
    });
    var texts = queryTexts.concat(
        candidates.map(function (row) {
          return row.text;
        })
      ),
      keys = texts.map(function (text) {
        return vectorCacheKey(text, config);
      }),
      // Repeated candidates and candidates equal to the query share one cached vector per key.
      /** @type {Record<string, string>} */
      textByKey = Object.create(null),
      uniqueKeys = keys.filter(function (key, index) {
        if (key in textByKey) return false;
        textByKey[key] = texts[index];
        return true;
      }),
      cache = options.cache || {},
      stored = typeof cache.getMany === 'function' ? await cache.getMany(uniqueKeys) : [],
      /** @type {Record<string, number[]>} */
      byKey = Object.create(null);
    (Array.isArray(stored) ? stored : []).forEach(function (row) {
      var vector = normalizedVector(row && row.vector);
      if (row && String(row.key || '') in textByKey && vector) byKey[String(row.key)] = vector;
    });
    var missing = uniqueKeys
      .filter(function (key) {
        return !byKey[key];
      })
      .map(function (key) {
        return { key: key, text: textByKey[key] };
      });
    // Batches are cached as they complete so a later failure keeps the finished progress.
    for (var at = 0; at < missing.length; at += EMBEDDING_BATCH_SIZE) {
      var batch = missing.slice(at, at + EMBEDDING_BATCH_SIZE),
        created = await requestEmbeddings(
          batch.map(function (row) {
            return row.text;
          }),
          config,
          options
        ),
        records = batch.map(function (row, index) {
          var record = { key: row.key, vector: created[index], updatedAt: Date.now() };
          byKey[row.key] = record.vector;
          return record;
        });
      if (typeof cache.putMany === 'function') await cache.putMany(records);
    }
    /** @type {Record<string, VectorMatch[]>} */
    var hits = {};
    Object.keys(groups).forEach(function (group) {
      if (activeGroups.indexOf(group) < 0) {
        hits[group] = [];
        return;
      }
      var groupCandidates = candidates
        .map(function (row, index) {
          return row.group === group ? { id: row.id, vector: byKey[keys[queryTexts.length + index]] } : null;
        })
        .filter(Boolean);
      hits[group] = topMatches(byKey[keys[queryAt[queryFor(group)]]], groupCandidates, groups[group]);
    });
    return {
      hits: hits,
      fingerprint:
        'vector_result_v2:' + JSON.stringify([routeIdentity(config), queryTexts, hits]),
      routeIdentity: routeIdentity(config),
    };
  }
  g.YeyuVectorRetrieval = {
    normalizedConfig: normalizedConfig,
    cosineSimilarity: cosineSimilarity,
    topMatches: topMatches,
    routeIdentity: routeIdentity,
    vectorCacheKey: vectorCacheKey,
    requestEmbeddings: requestEmbeddings,
    prepareRetrieval: prepareRetrieval,
  };
})(typeof window !== 'undefined' ? window : globalThis);
