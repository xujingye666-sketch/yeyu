// CHARX (Risu character archive) reading: a minimal ZIP reader and the assets card.json declares.
/**
 * A ZIP central directory entry.
 * @typedef {Object} CharxEntry
 * @property {number} flags
 * @property {number} method
 * @property {number} crc
 * @property {number} size
 * @property {number} compressedSize
 * @property {number} offset  Of the local header, from the archive start.
 * @property {string} name
 * @property {string | null} path  Normalized; null when it is empty or leaves the archive.
 */
/**
 * @typedef {Object} CharxArchive
 * @property {CharxEntry[]} entries
 * @property {(entry: CharxEntry | null | undefined) => Promise<Uint8Array<ArrayBuffer> | null>} read  Null without an entry.
 */
/**
 * A media asset card.json declares; readAsset sets `mediaHash`.
 * @typedef {Object} CharxAsset
 * @property {number} index  Position in card.data.assets.
 * @property {string} path
 * @property {string} ext
 * @property {string} type
 * @property {string} name
 * @property {string} uri
 * @property {string} [mediaHash]
 */
/**
 * @typedef {Object} CharxCard
 * @property {OpenRecord} card  card.json as stored.
 * @property {CharxAsset[]} assets  The assets that are not icons.
 * @property {CharxAsset | null} icon
 * @property {(asset: CharxAsset | null | undefined) => Promise<Uint8Array<ArrayBuffer> | null>} readAsset
 * @property {() => Promise<Uint8Array<ArrayBuffer> | null>} readModule
 */
/**
 * @typedef {Object} CharxApi
 * @property {(input: Uint8Array<ArrayBuffer> | ArrayBuffer) => Promise<CharxCard>} parse
 * @property {(input: Uint8Array<ArrayBuffer> | ArrayBuffer, format?: string) => Promise<CharxArchive>} openArchive
 * @property {(value: unknown) => string | null} normalizePath
 * @property {(bytes: Uint8Array) => number} crc32
 */
(function (root) {
  'use strict';
  var crcTable = Uint32Array.from({ length: 256 }, function (_, value) {
    for (var bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    return value >>> 0;
  });
  /** @type {CharxApi['crc32']} */
  function crc32(bytes) {
    var value = 0xffffffff;
    for (var byte of bytes) value = (value >>> 8) ^ crcTable[(value ^ byte) & 255];
    return (value ^ 0xffffffff) >>> 0;
  }
  /** @type {CharxApi['normalizePath']} */
  function normalizePath(value) {
    var path = String(value || '')
        .replace(/\\/g, '/')
        .trim(),
      parts = [];
    for (var part of path.split('/')) {
      if (part === '..') {
        if (!parts.length) return null;
        parts.pop();
      } else if (part && part !== '.') parts.push(part);
    }
    return parts.join('/') || null;
  }
  /**
   * @param {unknown} uri
   * @returns {string | null}
   */
  function embeddedPath(uri) {
    var match = String(uri || '')
      .trim()
      .match(/^(?:embeded:\/\/|embedded:\/\/|__asset:)(.*)$/i);
    return match ? normalizePath(match[1]) : null;
  }
  /** @type {CharxApi['openArchive']} */
  async function openArchive(input, format) {
    format = format || 'CHARX';
    var bytes = input instanceof Uint8Array ? input : new Uint8Array(input),
      view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    /**
     * @param {number} offset
     * @param {number} size
     */
    function check(offset, size) {
      if (!Number.isSafeInteger(offset) || offset < 0 || offset + size > bytes.length)
        throw new Error(format + ' 文件不完整，请重新获取后导入');
    }
    /** @param {number} offset */
    function u16(offset) {
      check(offset, 2);
      return view.getUint16(offset, true);
    }
    /** @param {number} offset */
    function u32(offset) {
      check(offset, 4);
      return view.getUint32(offset, true);
    }
    /** @param {number} offset */
    function u64(offset) {
      var result = u32(offset) + u32(offset + 4) * 4294967296;
      if (!Number.isSafeInteger(result)) throw new Error(format + ' 文件过大或已损坏，无法读取');
      return result;
    }
    var end = bytes.length - 22;
    while (end >= Math.max(0, bytes.length - 65557)) {
      if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length) break;
      end--;
    }
    if (end < Math.max(0, bytes.length - 65557)) throw new Error(format + ' 文件已损坏，请重新获取后导入');
    if (u16(end + 4) || u16(end + 6)) throw new Error(format + ' 不支持分卷 ZIP，请合并后重新导入');
    var count = u16(end + 10),
      directorySize = u32(end + 12),
      directoryOffset = u32(end + 16),
      directoryEnd = end;
    if (count === 65535 || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
      if (u32(end - 20) !== 0x07064b50 || u32(end - 16) || u32(end - 4) !== 1)
        throw new Error(format + ' 文件已损坏或为分卷压缩，请重新获取完整文件后导入');
      var zip64 = end - 76;
      while (zip64 >= 0) {
        if (
          u32(zip64) === 0x06064b50 &&
          u32(zip64 + 8) === 0 &&
          u64(zip64 + 4) >= 44 &&
          zip64 + 12 + u64(zip64 + 4) === end - 20 &&
          u32(zip64 + 44) === 0 &&
          u32(zip64 + 52) === 0 &&
          zip64 - u64(zip64 + 40) - u64(zip64 + 48) + u64(end - 12) === zip64
        )
          break;
        zip64--;
      }
      if (zip64 < 0 || u32(zip64 + 16) || u32(zip64 + 20) || u64(zip64 + 24) !== u64(zip64 + 32))
        throw new Error(format + ' 文件已损坏，请重新获取后导入');
      count = u64(zip64 + 32);
      directorySize = u64(zip64 + 40);
      directoryOffset = u64(zip64 + 48);
      directoryEnd = zip64;
    }
    var base = directoryEnd - directorySize - directoryOffset,
      cursor = base + directoryOffset,
      /** @type {CharxEntry[]} */
      entries = [];
    check(cursor, directorySize);
    for (var i = 0; i < count; i++) {
      if (u32(cursor) !== 0x02014b50) throw new Error(format + ' 文件已损坏，请重新获取后导入');
      var nameSize = u16(cursor + 28),
        extraSize = u16(cursor + 30),
        commentSize = u16(cursor + 32);
      check(cursor, 46 + nameSize + extraSize + commentSize);
      // name and path are set below.
      var entry = /** @type {CharxEntry} */ ({
        flags: u16(cursor + 8),
        method: u16(cursor + 10),
        crc: u32(cursor + 16),
        size: u32(cursor + 24),
        compressedSize: u32(cursor + 20),
        offset: u32(cursor + 42),
      });
      var nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameSize);
      if (
        !(entry.flags & 0x800) &&
        nameBytes.some(function (byte) {
          return byte > 127;
        })
      )
        throw new Error(format + ' 文件名不是 UTF-8，请用 UTF-8 重新打包后导入');
      try {
        entry.name = new TextDecoder('utf-8', { fatal: true }).decode(nameBytes);
      } catch {
        throw new Error(format + ' 文件名不是 UTF-8，请用 UTF-8 重新打包后导入');
      }
      if (u16(cursor + 34)) throw new Error(format + ' 不支持分卷 ZIP，请合并后重新导入');
      var extra = cursor + 46 + nameSize,
        extraEnd = extra + extraSize;
      while (extra + 4 <= extraEnd) {
        var tag = u16(extra),
          length = u16(extra + 2),
          position = extra + 4;
        if (position + length > extraEnd) throw new Error(format + ' 文件已损坏，请重新获取后导入');
        if (tag === 1) {
          for (var key of /** @type {const} */ (['size', 'compressedSize', 'offset'])) {
            if (entry[key] === 0xffffffff) {
              if (position + 8 > extra + 4 + length) throw new Error(format + ' 文件已损坏，请重新获取后导入');
              entry[key] = u64(position);
              position += 8;
            }
          }
        }
        extra = position = extra + 4 + length;
      }
      entry.path = normalizePath(entry.name);
      entries.push(entry);
      cursor += 46 + nameSize + extraSize + commentSize;
    }
    if (cursor !== directoryEnd || base < 0) throw new Error(format + ' 文件已损坏，请重新获取后导入');
    /** @type {CharxArchive['read']} */
    async function read(entry) {
      if (!entry) return null;
      if (entry.flags & 1) throw new Error(format + ' 文件已加密，请解密后重新导入');
      var local = base + entry.offset;
      if (u32(local) !== 0x04034b50) throw new Error(format + ' 文件已损坏，请重新获取后导入');
      if (u16(local + 6) & 1) throw new Error(format + ' 文件已加密，请解密后重新导入');
      if (u16(local + 8) !== entry.method) throw new Error(format + ' 文件已损坏，请重新获取后导入');
      var start = local + 30 + u16(local + 26) + u16(local + 28);
      check(start, entry.compressedSize);
      if (start + entry.compressedSize > base + directoryOffset) throw new Error(format + ' 文件已损坏，请重新获取后导入');
      var content = bytes.subarray(start, start + entry.compressedSize);
      if (entry.method === 8) {
        /** @type {DecompressionStream} */
        var decompressor;
        try {
          decompressor = new DecompressionStream('deflate-raw');
        } catch {
          throw new Error('当前系统不支持解压 ' + format + ' 文件，请更新手机系统 WebView 后重试');
        }
        var reader = new Blob([content]).stream().pipeThrough(decompressor).getReader(),
          length = 0,
          /** @type {Uint8Array[]} */
          chunks = [];
        try {
          while (true) {
            var chunk = await reader.read();
            if (chunk.done) break;
            if (length + chunk.value.length > entry.size) throw new Error(format + ' 文件已损坏，请重新获取后导入');
            chunks.push(chunk.value);
            length += chunk.value.length;
          }
        } finally {
          await reader.cancel();
        }
        if (length !== entry.size) throw new Error(format + ' 文件已损坏，请重新获取后导入');
        content = new Uint8Array(length);
        var offset = 0;
        chunks.forEach(function (chunk) {
          content.set(chunk, offset);
          offset += chunk.length;
        });
      } else if (entry.method !== 0) throw new Error(format + ' 文件压缩方式暂不支持，请用标准 ZIP 重新打包后导入');
      if (content.length !== entry.size) throw new Error(format + ' 文件已损坏，请重新获取后导入');
      if (crc32(content) !== entry.crc) throw new Error(format + ' 文件校验失败，可能已损坏，请重新获取后导入');
      return content;
    }
    return { entries: entries, read: read };
  }
  /** @param {string} ext */
  function mediaType(ext) {
    var types = root.YeyuPure.mediaTypes;
    return Object.prototype.hasOwnProperty.call(types, ext) ? types[ext] : '';
  }
  /** @type {CharxApi['parse']} */
  async function parse(input) {
    var archive = await openArchive(input),
      cardEntry = archive.entries
        .filter(function (entry) {
          return entry.path && entry.path.split('/').pop() === 'card.json' && !entry.path.startsWith('__MACOSX/');
        })
        // Only entries with a path pass the filter.
        .sort(function (a, b) {
          return /** @type {string} */ (a.path).split('/').length - /** @type {string} */ (b.path).split('/').length;
        })[0];
    if (!cardEntry) throw new Error('CHARX 文件里缺少角色卡数据，请确认文件是否正确');
    // read returns null only without an entry.
    /** @type {OpenRecord | null} */
    var card = JSON.parse(new TextDecoder().decode(/** @type {Uint8Array} */ (await archive.read(cardEntry))));
    if (!card || card.spec === undefined) throw new Error('CHARX 里的角色卡格式无法识别，请确认文件是否正确');
    // A folder compressed as a whole puts card.json under that folder. Declared paths are looked up at
    // the archive root first (the CHARX layout ST also reads), then beside card.json.
    var cardDirectory = /** @type {string} */ (cardEntry.path).split('/').slice(0, -1).join('/');
    /**
     * @param {string} path
     * @returns {CharxEntry | null}
     */
    function findEntry(path) {
      var candidates = cardDirectory ? [path, normalizePath(cardDirectory + '/' + path)] : [path];
      for (var candidate of candidates) {
        var found =
          candidate &&
          archive.entries.find(function (entry) {
            return entry.path === candidate;
          });
        if (found) return found;
      }
      return null;
    }
    // The filter drops the nulls.
    var assets = /** @type {CharxAsset[]} */ (
      (Array.isArray(card.data && card.data.assets) ? card.data.assets : [])
        .map(function (/** @type {OpenRecord | null} */ asset, /** @type {number} */ index) {
          if (!asset) return null;
          var path = embeddedPath(asset.uri),
            ext = String(asset.ext || '')
              .trim()
              .toLowerCase()
              .replace(/^\./, '');
          if (!ext && path) {
            // ST derives the fallback with path.extname, which reports no extension for a dotfile such
            // as `assets/.png`; the leading dot there is the whole name, not a type.
            var base = /** @type {string} */ (path.split('/').pop()),
              dot = base.lastIndexOf('.');
            if (dot > 0) ext = base.slice(dot + 1).toLowerCase();
          }
          return path
            ? {
                index: index,
                path: path,
                ext: ext,
                type: String(asset.type || '').toLowerCase(),
                name: String(asset.name || ''),
                uri: String(asset.uri || ''),
              }
            : null;
        })
        .filter(function (/** @type {CharxAsset | null} */ asset) {
          return asset && mediaType(asset.ext);
        })
    );
    // Only images can become the icon. Audio and video are kept as assets so Risu display tags
    // ({{audio::}}, {{bgm::}}, {{video::}}) resolve them by name, as they already do for module assets.
    var icons = assets.filter(function (asset) {
        return asset.type === 'icon' && mediaType(asset.ext).startsWith('image/');
      }),
      icon =
        icons.find(function (asset) {
          return asset.name.toLowerCase() === 'main';
        }) || icons[0];
    var selected = assets.filter(function (asset) {
      return asset.type !== 'icon' && asset.type !== 'user_icon';
    });
    /** @type {CharxCard['readAsset']} */
    async function readAsset(asset) {
      if (!asset) return null;
      var entry = findEntry(asset.path);
      asset.mediaHash = entry ? 'charx-crc32:' + entry.crc.toString(16) + ':' + entry.size : '';
      return archive.read(entry);
    }
    return {
      card: card,
      assets: selected,
      icon: icon || null,
      readAsset: readAsset,
      readModule: function () {
        return archive.read(findEntry('module.risum'));
      },
    };
  }
  root.YeyuCharx = { parse: parse, openArchive: openArchive, normalizePath: normalizePath, crc32: crc32 };
})(typeof window !== 'undefined' ? window : globalThis);
