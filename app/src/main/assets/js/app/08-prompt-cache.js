// ===== Anthropic prompt cache =====
// Decides which blocks of a main-chat request carry a one-hour cache mark. A write costs twice the plain price and
// only pays off when a later request starts with the same bytes, so marks follow what the conversation's own requests
// have shown to stay the same: the text itself is never touched. Rules checked 2026-12-26:
// https://platform.claude.com/docs/en/build-with-claude/prompt-caching
// Only hashes are kept, in localStorage, so a chat resumed after a restart still finds its cache. Losing them costs one write.
/**
 * What a request is to the conversation's cache: `turn` moves the chat forward, `retake` asks for the same turn again,
 * `other` (continuing, impersonating) ends differently and only reads what is already stored.
 * @typedef {{ conversation: string, kind: 'turn' | 'retake' | 'other' }} PromptCacheRequest
 */
/**
 * One request compared with the one before it: how many leading blocks were kept, of how many, and whether it asked
 * for the same turn again.
 * @typedef {{ kept: number, size: number, again?: boolean }} PromptCacheMove
 */
/**
 * @typedef {object} PromptCacheRecord
 * @property {string[]} last Prefix hashes of the last turn or retake (including possible breaks in the system text).
 * @property {PromptCacheMove[]} moves
 * @property {{ [hash: string]: number }} stored When each prefix was last stored or read.
 * @property {{ [hash: string]: number[] }} [cuts] Internal line boundaries used by each stored prefix.
 * @property {number} misses Reads in a row the provider did not serve although it was charging for writes.
 * @property {boolean} unread The last marks were a fresh write that no request has read yet.
 * @property {number} pausedUntil
 * @property {number} usedAt
 */
/**
 * @typedef {object} PromptCachePlan
 * @property {boolean} marked
 * @property {() => void} accepted The provider took the request.
 * @property {(usage: OpenRecord | null | undefined) => void} served The usage it reported.
 */
var AnthropicPromptCache = (function () {
  const STORAGE_KEY = 'yeyu_prompt_cache_v1',
    CONVERSATIONS_KEPT = 8,
    MOVES_KEPT = 6,
    // A little under the hour, so a mark meant as a read does not turn into a write.
    STORED_MS = 55 * 60 * 1000,
    MISSES_BEFORE_PAUSE = 2,
    PAUSE_MS = 60 * 60 * 1000;
  /** @type {Set<string>} */
  const refused = new Set();
  // The records of this run once storage turned one down; without them every request would look like the first.
  /** @type {{ [key: string]: PromptCacheRecord } | null} */
  var unsaved = null;

  /** @returns {{ [key: string]: PromptCacheRecord }} */
  function readRecords() {
    if (unsaved) return unsaved;
    try {
      var value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return value && typeof value === 'object' ? value : {};
    } catch {
      return {};
    }
  }
  /**
   * @param {string} key
   * @param {PromptCacheRecord} record
   */
  function writeRecord(key, record) {
    var records = readRecords();
    record.usedAt = Date.now();
    records[key] = record;
    Object.keys(records)
      .sort(function (a, b) {
        return records[b].usedAt - records[a].usedAt;
      })
      .slice(CONVERSATIONS_KEPT)
      .forEach(function (old) {
        delete records[old];
      });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
      unsaved = null;
    } catch {
      unsaved = records;
    }
  }
  /** @param {AppProviderRoute} route */
  function refusalKey(route) {
    return route.apiUrl + '\n' + route.model;
  }

  // World book entries arrive joined by newlines. Compare those lines without sending a block per line:
  // the separator belongs to the next entry, so adding that entry keeps the previous one byte-for-byte.
  /**
   * @param {NativeMessagePart} part
   * @returns {NativeMessagePart[]}
   */
  function systemLines(part) {
    var text = part.text || '';
    if (!text.includes('\n')) return [part];
    var /** @type {NativeMessagePart[]} */ lines = [],
      start = 0,
      end = 0;
    for (var match of text.matchAll(/[^\r\n]+/g)) {
      if (!match[0].trim()) continue;
      if (end) {
        lines.push({ type: 'text', text: text.slice(start, end) });
        start = end;
      }
      end = match.index + match[0].length;
    }
    lines.push({ type: 'text', text: text.slice(start) });
    return lines;
  }

  // Each hash covers everything before it. An image anywhere changes how the provider reads every message.
  /**
   * @typedef {{ blocks: NativeMessagePart[], hashes: string[], inside: Set<number>, lead: number, longest: number }} CacheBlocks
   */
  /**
   * @param {AnthropicWire} wire
   * @returns {CacheBlocks}
   */
  function readBlocks(wire) {
    var /** @type {NativeMessagePart[]} */ blocks = [],
      /** @type {string[]} */ hashes = [],
      /** @type {Set<number>} */ inside = new Set(),
      longest = 0,
      longestSize = 0,
      hash = '',
      pictures = wire.messages.some(function (turn) {
        return turn.content.some(function (part) {
          return part.type === 'image';
        });
      });
    /**
     * @param {string} role
     * @param {NativeMessagePart} part
     */
    function add(role, part) {
      hash = streamDraftHash(hash + '\n' + role + '\n' + JSON.stringify(part));
      blocks.push(part);
      hashes.push(hash);
    }
    for (var part of wire.system || []) {
      var lines = systemLines(part);
      lines.forEach(function (line, index) {
        add(index ? 'system+' : 'system', line);
        if (index < lines.length - 1) inside.add(blocks.length - 1);
        var size = (line.text || '').trim().length;
        if (size > longestSize) {
          longest = blocks.length;
          longestSize = size;
        }
      });
    }
    var lead = blocks.length;
    wire.messages.forEach(function (turn) {
      turn.content.forEach(function (part) {
        add(turn.role + (pictures ? '+' : ''), part);
      });
    });
    return {
      blocks: blocks,
      hashes: hashes,
      inside: inside,
      lead: lead,
      longest: longest,
    };
  }
  // A short cache can expire, or acquire a new cut, without affecting a longer entry written
  // earlier. Remember each entry's own layout, so we can reproduce the longest match exactly.
  /**
   * @param {PromptCacheRecord} record
   * @param {string[]} hashes
   * @param {Set<number>} marked
   * @param {Set<number>} cuts
   * @param {number} now
   */
  function rememberPrefixes(record, hashes, marked, cuts, now) {
    var layouts = record.cuts || (record.cuts = {});
    Object.keys(record.stored).forEach(function (hash) {
      if (now - record.stored[hash] < STORED_MS) return;
      delete record.stored[hash];
      delete layouts[hash];
    });
    marked.forEach(function (index) {
      var hash = hashes[index],
        layout = Array.from(cuts).filter(function (cut) {
          return cut < index;
        });
      record.stored[hash] = now;
      if (layout.length) layouts[hash] = layout;
      else delete layouts[hash];
    });
  }
  /**
   * @param {AnthropicWire} wire
   * @param {CacheBlocks} read
   * @param {Set<number>} marked
   * @param {Set<number>} cuts
   */
  function applyMarks(wire, read, marked, cuts) {
    if (!marked.size) return;
    var /** @type {NativeMessagePart[]} */ system = [],
      start = 0;
    read.blocks.forEach(function (part, index) {
      if (read.inside.has(index) && !cuts.has(index)) return;
      if (index < read.lead) {
        if (index > start)
          part = {
            type: 'text',
            text: read.blocks
              .slice(start, index + 1)
              .map(function (line) {
                return line.text;
              })
              .join(''),
          };
        system.push(part);
        start = index + 1;
      }
      if (marked.has(index)) part.cache_control = { type: 'ephemeral', ttl: '1h' };
    });
    if (read.lead) wire.system = system;
  }
  /**
   * @param {string[]} before
   * @param {string[]} now
   */
  function keptBlocks(before, now) {
    var kept = 0;
    while (kept < before.length && kept < now.length && before[kept] === now[kept]) kept++;
    return kept;
  }

  // How far the request may be marked, going by the conversation's recent moves. A prefix is worth storing when the
  // latest move kept it and more than two in three did: below that a write at twice the price is not earned back.
  /**
   * @param {PromptCacheMove[]} moves
   * @param {number} lead How many blocks stand before the chat.
   * @param {number} total
   */
  function steadyPrefix(moves, lead, total) {
    var turns = moves.filter(function (move) {
        return !move.again;
      }),
      least = turns.reduce(function (tail, move) {
        return Math.min(tail, move.size - move.kept);
      }, Infinity),
      // The part at the end that every turn rewrites. It is only known once turns of different length agree on it:
      // after a change near the front everything behind counts as rewritten too, and that grows with the chat.
      sizes = new Set(
        turns
          .filter(function (move) {
            return move.size - move.kept === least;
          })
          .map(function (move) {
            return move.size;
          })
      ),
      tail = sizes.size > 1 ? least : 0;
    /**
     * @param {number} length
     * @param {number} rewritten
     */
    function steady(length, rewritten) {
      var held = moves.map(function (move) {
        return move.kept >= Math.min(length, move.size - rewritten);
      });
      return !held.length || (held[held.length - 1] && held.filter(Boolean).length * 3 > held.length * 2);
    }
    var breaks = moves
        .filter(function (move) {
          // Asking for a turn again says nothing about where the next turn will differ.
          return move.kept <= total && (!move.again || move.kept <= lead) && steady(move.kept, tail);
        })
        .map(function (move) {
          return move.kept;
        })
        .sort(function (a, b) {
          return a - b;
        }),
      end = tail ? total - tail : 0;
    return {
      lead: steady(lead, 0) ? lead : 0,
      // Where the front of the request last came apart: stored on its own, it survives the next time.
      hinge: breaks[0] || 0,
      end: end > 0 && steady(end, tail) ? end : breaks[breaks.length - 1] || 0,
    };
  }

  /** @param {NativeMessagePart} part */
  function markable(part) {
    if (part.type === 'thinking' || part.type === 'redacted_thinking') return false;
    return part.type !== 'text' || !!String(part.text).trim();
  }
  /**
   * Marks the request in place; null when it goes out unmarked.
   * @param {AppProviderRoute} route
   * @param {AnthropicWire} wire
   * @param {PromptCacheRequest} request
   * @returns {PromptCachePlan | null}
   */
  function mark(route, wire, request) {
    if (refused.has(refusalKey(route))) return null;
    // The model and its thinking settings are part of what the provider stores.
    var key = streamDraftHash(
        JSON.stringify(
          /** @type {unknown[]} */ ([
            request.conversation,
            route.apiUrl,
            wire.model,
            wire.thinking,
            wire.output_config,
          ]).concat(wire.tools || [])
        )
      ),
      now = Date.now(),
      known = readRecords()[key],
      /** @type {PromptCacheRecord} */
      record = (known && Array.isArray(known.last) && known) || {
        last: [],
        moves: [],
        stored: {},
        misses: 0,
        unread: false,
        pausedUntil: 0,
        usedAt: 0,
      };
    if (record.pausedUntil > now) return null;
    var read = readBlocks(wire),
      blocks = read.blocks,
      hashes = read.hashes,
      kept = keptBlocks(record.last, hashes),
      repeated = kept === hashes.length && kept === record.last.length,
      moves = record.moves;
    if (request.kind !== 'other' && record.last.length)
      moves = moves
        .concat({
          kept: kept,
          size: record.last.length,
          again: request.kind === 'retake' || repeated,
        })
        .slice(-MOVES_KEPT);
    var stored = 0;
    hashes.forEach(function (hash, index) {
      if (now - (record.stored[hash] || 0) < STORED_MS) stored = index + 1;
    });
    var cuts = new Set(record.cuts && record.cuts[hashes[stored - 1]]),
      lengths = [stored];
    // On the first system write also cover the longest line in case a shorter entry following it
    // disappears. This never extends the paid prefix. Later requests use observed breaks instead.
    if (request.kind !== 'other') {
      var prefix = steadyPrefix(moves, read.lead, blocks.length);
      lengths.push(prefix.lead, prefix.hinge, prefix.end);
      if (!record.last.length && prefix.lead) lengths.push(read.longest);
    }
    // Someone who writes once every few hours never reads what was stored: after one such write, only a message
    // that follows within the hour stores again.
    if (!stored && record.unread && now - record.usedAt >= STORED_MS) lengths = [];
    var /** @type {Set<number>} */ marked = new Set();
    lengths.forEach(function (length) {
      // An empty block cannot carry a mark, nor can thinking.
      while (length > 0 && !markable(blocks[length - 1])) length--;
      // Do not cut up a longer prefix we can already read.
      if (read.inside.has(length - 1)) {
        if (length < stored && !cuts.has(length - 1)) return;
        cuts.add(length - 1);
      }
      if (length > 0) marked.add(length - 1);
    });
    applyMarks(wire, read, marked, cuts);
    return {
      marked: marked.size > 0,
      accepted: function () {
        record.moves = moves;
        if (request.kind !== 'other') record.last = hashes;
        if (marked.size) record.unread = !stored;
        rememberPrefixes(record, hashes, marked, cuts, now);
        writeRecord(key, record);
      },
      // A relay that spreads requests over several accounts charges for every write and never serves one.
      served: function (usage) {
        if (!usage || !stored) return;
        if (Number(usage.cache_read_input_tokens) > 0) record.misses = 0;
        else if (Number(usage.cache_creation_input_tokens) > 0) record.misses++;
        else return;
        if (record.misses >= MISSES_BEFORE_PAUSE) {
          record.misses = 0;
          record.stored = {};
          record.cuts = {};
          record.pausedUntil = Date.now() + PAUSE_MS;
        }
        writeRecord(key, record);
      },
    };
  }
  /** @param {AppProviderRoute} route */
  function refuse(route) {
    refused.add(refusalKey(route));
  }
  return { mark: mark, refuse: refuse };
})();
// The marks across the attempts of one logical request; without a `request`, or for another protocol, it does nothing.
/**
 * @param {AppProviderRoute} route
 * @param {PromptCacheRequest | null | undefined} request
 */
function promptCacheAttempts(route, request) {
  var active = route.protocol === 'anthropic' ? request : null,
    dropped = false,
    /** @type {PromptCachePlan | null} */ plan = null;
  return {
    /** @param {AnthropicWire} wire */
    mark: function (wire) {
      plan = active ? AnthropicPromptCache.mark(route, wire, active) : null;
    },
    accepted: function () {
      if (plan) plan.accepted();
      if (dropped) AnthropicPromptCache.refuse(route);
    },
    /** @param {OpenRecord | null | undefined} usage */
    served: function (usage) {
      if (plan) plan.served(usage);
    },
    // The user never asked for the marks, so a refusal they may have caused is not shown: the request goes out once
    // more without them, and only if that is accepted are they to blame. A refusal may be about them when it names
    // them, or when it is a plain "bad request" that blames nothing else the request can do without (`blamed`):
    // relays often answer an unknown field with the latter.
    /**
     * @param {number} status
     * @param {string} text
     * @param {string} blamed
     */
    dropAfterRefusal: function (status, text, blamed) {
      var named = /cache[_ -]?control|prompt[_ -]?cach|\bephemeral\b|\bttl\b/i.test(text);
      if (!plan || !plan.marked || !(named || (!blamed && (status === 400 || status === 422)))) return false;
      active = null;
      dropped = true;
      return true;
    },
  };
}
