// Preserve source macro spans through derived script edits; evaluation and alignment run in a Worker.
/**
 * One node of the CBS output trace (YeyuRisuCBS.evaluate with `outputTrace`).
 * @typedef {Object} RisuHistoryTraceRow
 * @property {string} source  The node's source text.
 * @property {string} text  What the node rendered.
 * @property {boolean} macro  False for literal text.
 * @property {number} start  Of `source` in the evaluated text.
 * @property {number} end
 * @property {RisuHistoryTraceRow[]} children
 */
/**
 * A stretch both texts share: `left` in the old text, `right` in the new one.
 * @typedef {Object} RisuHistoryRun
 * @property {number} left
 * @property {number} right
 * @property {number} length
 */
/** @typedef {{value: string, added?: boolean, removed?: boolean}} RisuHistoryDiffPart */
/**
 * A trace node placed in rendered text: `start`/`end` in the rendered text, `sourceStart`/`sourceEnd`
 * in the evaluated source.
 * @typedef {Object} RisuHistorySpan
 * @property {number} start
 * @property {number} end
 * @property {string} source
 * @property {boolean} macro
 * @property {number} parent  Id of the enclosing span; -1 at the top.
 * @property {number} id  Index in the span list.
 * @property {number} sourceStart
 * @property {number} sourceEnd
 * @property {number} children  How many child rows the trace node has.
 */
/**
 * Replace `start`..`end` with `text`.
 * @typedef {Object} RisuHistoryEdit
 * @property {number} start
 * @property {number} end
 * @property {string} text
 */
/**
 * @typedef {Object} RisuHistoryApi
 * @property {(before: string, after: string, trace: RisuHistoryTraceRow[]) => string} retainTemplate
 *   `after` with the macros of `before` that survived the edit put back as source.
 * @property {(before: string, first: RisuHistoryTraceRow[], later: RisuHistoryTraceRow[]) => RisuHistoryTraceRow[] | null} followTrace
 *   The trace of two evaluations in a row, `later` being that of `before`, which `first` rendered; null when the
 *   two do not line up.
 * @property {(before: string, after: string, offset: number) => number} mapOffset
 */
/** @param {typeof globalThis} g */
function installYeyuRisuHistory(g) {
  'use strict';
  // Diff time grows with the square of the edit distance: a status block replaced by a page of HTML takes
  // seconds. Past this distance everything between the shared start and end counts as rewritten.
  const MAX_EDIT_LENGTH = 2000;
  /**
   * @param {string} before
   * @param {string} after
   * @returns {RisuHistoryDiffPart[]}
   */
  function differences(before, after) {
    if (before === after) return [{ value: before }];
    const parts = g.YeyuTextDiff.diffChars(before, after, { maxEditLength: MAX_EDIT_LENGTH });
    if (parts) return parts;
    const shorter = Math.min(before.length, after.length);
    let head = 0,
      tail = 0;
    while (head < shorter && before[head] === after[head]) head++;
    while (tail < shorter - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
    return [
      { value: before.slice(0, head) },
      { value: before.slice(head, before.length - tail), removed: true },
      { value: after.slice(head, after.length - tail), added: true },
      { value: before.slice(before.length - tail) },
    ].filter((part) => part.value);
  }
  /**
   * @param {RisuHistoryDiffPart[]} parts
   * @returns {RisuHistoryRun[]}
   */
  function equalRuns(parts) {
    let left = 0,
      right = 0;
    const equals = [];
    for (const part of parts) {
      if (!part.added && !part.removed) equals.push({ left, right, length: part.value.length });
      if (!part.added) left += part.value.length;
      if (!part.removed) right += part.value.length;
    }
    return equals;
  }
  /**
   * Moves each span into the new text; spans not inside one shared stretch are dropped.
   * @template {{ start: number, end: number }} T
   * @param {RisuHistoryRun[]} equals
   * @param {T[]} spans
   * @returns {T[]}
   */
  function remap(equals, spans) {
    return spans.flatMap((span) => {
      const match = equals.find((eq) => span.start >= eq.left && span.end <= eq.left + eq.length);
      return match
        ? [{ ...span, start: match.right + span.start - match.left, end: match.right + span.end - match.left }]
        : [];
    });
  }
  /**
   * Where each character of a rendered literal stands in its source, which may have lost indentation on the way;
   * null when more than that differs.
   * @param {string} source
   * @param {string} text
   * @returns {number[] | null}
   */
  function sourcePositions(source, text) {
    const positions = [];
    let at = 0;
    for (const character of text.split('')) {
      while (at < source.length && source[at] !== character && /\s/.test(source[at])) at++;
      if (source[at] !== character) return null;
      positions.push(at++);
    }
    return positions;
  }
  /** @type {RisuHistoryApi['retainTemplate']} */
  function retainedTemplate(before, after, trace) {
    /** @type {RisuHistorySpan[]} */
    const nodes = [];
    /**
     * @param {RisuHistoryTraceRow[]} rows
     * @param {string} actual  The text the rows rendered to.
     * @param {number} offset  Of `actual` in `before`.
     * @param {number} parent
     */
    function visit(rows, actual, offset, parent) {
      const joined = rows.map((row) => row.text).join(''),
        runs = equalRuns(differences(joined, actual));
      let at = 0;
      for (const row of rows) {
        const id = nodes.length;
        const span = {
          start: at,
          end: at + row.text.length,
          source: row.source,
          macro: row.macro,
          parent,
          id,
          sourceStart: row.start,
          sourceEnd: row.end,
          children: row.children.length,
        };
        const mapped = remap(runs, [span])[0];
        if (mapped) {
          mapped.start += offset;
          mapped.end += offset;
          nodes.push(mapped);
          if (row.children.length) visit(row.children, row.text, mapped.start, id);
        }
        at += row.text.length;
      }
    }
    visit(trace, before, 0, -1);
    const parts = differences(before, after);
    /** @type {RisuHistoryEdit[]} */
    const hunks = [];
    let oldOffset = 0,
      active;
    for (const part of parts) {
      if (!part.added && !part.removed) {
        oldOffset += part.value.length;
        active = null;
        continue;
      }
      if (!active) {
        active = { start: oldOffset, end: oldOffset, text: '' };
        hunks.push(active);
      }
      if (part.removed) {
        oldOffset += part.value.length;
        active.end = oldOffset;
      } else active.text += part.value;
    }
    const retained = remap(equalRuns(parts), nodes).filter((row) => row.macro);
    for (const block of nodes.filter((row) => row.macro && row.children)) {
      if (retained.some((row) => row.id === block.id)) continue;
      const edits = hunks.filter((h) => h.end > block.start && h.start < block.end);
      if (!edits.length || edits.some((h) => h.start < block.start || h.end > block.end)) continue;
      const patches = [];
      /** @type {Map<RisuHistorySpan, RisuHistoryEdit[]>} */
      const macroEdits = new Map();
      let safe = true;
      for (const edit of edits) {
        const leaves = nodes.filter(
          (row) =>
            (!row.macro || !row.children) &&
            row.start <= edit.start &&
            row.end >= edit.end &&
            row.sourceStart >= block.sourceStart &&
            row.sourceEnd <= block.sourceEnd
        );
        if (leaves.length !== 1) {
          safe = false;
          break;
        }
        const leaf = leaves[0];
        if (
          nodes.filter((row) => row.sourceStart === leaf.sourceStart && row.sourceEnd === leaf.sourceEnd).length !== 1
        ) {
          safe = false;
          break;
        }
        if (leaf.macro && leaf.source !== before.slice(leaf.start, leaf.end)) {
          if (!macroEdits.has(leaf)) macroEdits.set(leaf, []);
          /** @type {RisuHistoryEdit[]} */ (macroEdits.get(leaf)).push(edit); // Set on the line above.
          continue;
        }
        const positions = sourcePositions(leaf.source, before.slice(leaf.start, leaf.end)),
          from = edit.start - leaf.start,
          to = edit.end - leaf.start;
        if (!positions || !positions.length) {
          safe = false;
          break;
        }
        // Indentation the rendering dropped goes with a line break removed before it.
        positions.push(positions[positions.length - 1] + 1);
        patches.push({
          start: leaf.sourceStart - block.sourceStart + positions[from],
          end: leaf.sourceStart - block.sourceStart + positions[to],
          text: edit.text,
        });
      }
      if (!safe) continue;
      // An edited expansion becomes this leaf's literal result; its enclosing condition and
      // unrelated macros remain dynamic. Aggregate edits before replacing the one source span.
      for (const [leaf, changes] of macroEdits) {
        let text = before.slice(leaf.start, leaf.end);
        for (const edit of changes.sort((a, b) => b.start - a.start))
          text = text.slice(0, edit.start - leaf.start) + edit.text + text.slice(edit.end - leaf.start);
        patches.push({ start: leaf.sourceStart - block.sourceStart, end: leaf.sourceEnd - block.sourceStart, text });
      }
      let source = block.source;
      for (const patch of patches.sort((a, b) => b.start - a.start))
        source = source.slice(0, patch.start) + patch.text + source.slice(patch.end);
      /** @param {number} pos */
      const shift = (pos) =>
        hunks.filter((h) => h.end <= pos).reduce((sum, h) => sum + h.text.length - (h.end - h.start), 0);
      retained.push({ ...block, source, start: block.start + shift(block.start), end: block.end + shift(block.end) });
    }
    // Ids run through the source, a block before what it holds: a macro that shows nothing keeps its turn as well.
    retained.sort((a, b) => a.start - b.start || a.id - b.id);
    let out = '',
      at = 0;
    /** @type {Set<number>} */
    const used = new Set();
    for (const span of retained) {
      if (/\{\{\s*(?:slot|tempvar|gettempvar)(?:::|:|\s)/i.test(span.source)) {
        let ancestor = span.parent,
          requiresScope = false;
        while (ancestor >= 0) {
          if (/^\{\{#each\b/.test(nodes[ancestor].source) && !used.has(ancestor)) requiresScope = true;
          ancestor = nodes[ancestor].parent;
        }
        if (requiresScope) continue;
      }
      let parent = span.parent,
        owned = false;
      while (parent >= 0) {
        if (used.has(parent)) {
          owned = true;
          break;
        }
        parent = nodes[parent].parent;
      }
      if (owned || span.start < at) continue;
      out += after.slice(at, span.start) + span.source;
      at = span.end;
      used.add(span.id);
    }
    return out + after.slice(at);
  }

  /** @type {RisuHistoryApi['followTrace']} */
  function followTrace(before, first, later) {
    /** @param {'source' | 'text'} key @param {RisuHistoryTraceRow[]} rows */
    const joined = (key, rows) => rows.map((row) => row[key]).join('');
    if (joined('text', first) !== before || joined('source', later) !== before) return null;
    const result = joined('text', later);
    /**
     * Where a place in `before` ends up; null inside a macro, whose result has no such place.
     * @param {number} at
     */
    function place(at) {
      let left = 0,
        right = 0;
      for (const row of later) {
        if (at <= left) break;
        if (at < left + row.source.length) return row.macro || row.source !== row.text ? null : right + at - left;
        left += row.source.length;
        right += row.text.length;
      }
      return right;
    }
    /**
     * @param {RisuHistoryTraceRow} row
     * @param {number} start  Of the row's text in `before`.
     * @returns {RisuHistoryTraceRow | null}
     */
    function follow(row, start) {
      const from = place(start),
        to = place(start + row.text.length);
      if (from === null || to === null) return null;
      const text = result.slice(from, to);
      // Children are kept only when every one has its exact place: with one missing, the rest would be looked up by
      // their words, and the same words may stand elsewhere. Without them an edited block is stored as it reads.
      let children = [],
        at = start;
      if (joined('text', row.children) === row.text)
        for (const child of row.children) {
          const followed = follow(child, at);
          if (!followed) {
            children = [];
            break;
          }
          children.push(followed);
          at += child.text.length;
        }
      return { ...row, text, macro: row.macro || text !== row.text, children };
    }
    /** @type {RisuHistoryTraceRow[]} */
    const rows = [];
    /** @type {RisuHistoryTraceRow | null} */
    let open = null;
    let at = 0;
    for (const row of first) {
      // Rows that only together made up a macro give one result and stand as one.
      open = open
        ? {
            source: open.source + row.source,
            text: open.text + row.text,
            macro: true,
            start: open.start,
            end: row.end,
            children: [],
          }
        : row;
      const followed = follow(open, at);
      if (!followed) continue;
      rows.push(followed);
      at += open.text.length;
      open = null;
    }
    return rows;
  }

  /** @type {RisuHistoryApi['mapOffset']} */
  function mapOffset(before, after, offset) {
    let left = 0,
      right = 0;
    for (const part of differences(before, after)) {
      if (left >= offset) return right;
      if (part.added) {
        right += part.value.length;
        continue;
      }
      if (left + part.value.length >= offset) return part.removed ? right : right + offset - left;
      left += part.value.length;
      if (!part.removed) right += part.value.length;
    }
    return right;
  }
  g.YeyuRisuHistory = Object.freeze({
    retainTemplate: retainedTemplate,
    followTrace: followTrace,
    mapOffset: mapOffset,
  });
}
installYeyuRisuHistory(typeof window !== 'undefined' ? window : globalThis);
(typeof window !== 'undefined' ? window : globalThis).YeyuRisuHistoryInstaller = installYeyuRisuHistory;
