/**
 * Small PDF text extractor for official school statistics PDFs.
 *
 * Only what those documents use is supported: classic and compressed PDF
 * objects, FlateDecode content streams, ToUnicode CMaps, simple and Type0
 * fonts, text matrices and Form XObjects. It returns positioned text runs so
 * table parsers can align sparse columns by x position instead of guessing
 * from whitespace. It is not a general PDF renderer.
 */

import zlib from "node:zlib";

const WIN_ANSI = new TextDecoder("windows-1252");
const IDENTITY = [1, 0, 0, 1, 0, 0];

function multiplyMatrix(m, n) {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
}

function inflate(buffer) {
  if (!buffer || buffer.length === 0) return null;
  for (const fn of [zlib.inflateSync, zlib.inflateRawSync]) {
    try {
      return fn(buffer);
    } catch {
      // Try the next decoder.
    }
  }
  return null;
}

/** Parse every indirect object, including objects stored in object streams. */
export function parsePdfObjects(buffer) {
  const text = buffer.toString("latin1");
  const objects = new Map();
  const regex = /(\d+)\s+(\d+)\s+obj\b/g;
  let coveredUntil = 0;
  let match;
  while ((match = regex.exec(text))) {
    if (match.index < coveredUntil) continue;
    const id = Number(match[1]);
    const bodyStart = regex.lastIndex;
    const endobj = text.indexOf("endobj", bodyStart);
    const stream = text.indexOf("stream", bodyStart);
    let dict;
    let data = null;
    let end;
    if (stream >= 0 && (endobj < 0 || stream < endobj)) {
      dict = text.slice(bodyStart, stream);
      let dataStart = stream + 6;
      if (text[dataStart] === "\r") dataStart += 1;
      if (text[dataStart] === "\n") dataStart += 1;
      const lengthMatch = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
      let dataEnd = -1;
      let afterStream;
      if (lengthMatch) {
        const candidate = dataStart + Number(lengthMatch[1]);
        if (candidate <= buffer.length && /^\s*endstream/.test(text.slice(candidate, candidate + 20))) {
          dataEnd = candidate;
        }
      }
      if (dataEnd < 0) {
        const endstream = text.indexOf("endstream", dataStart);
        dataEnd = endstream;
        while (dataEnd > dataStart && (text[dataEnd - 1] === "\n" || text[dataEnd - 1] === "\r")) {
          dataEnd -= 1;
        }
        afterStream = endstream + "endstream".length;
      } else {
        afterStream = text.indexOf("endstream", dataEnd) + "endstream".length;
      }
      data = buffer.subarray(dataStart, dataEnd);
      const endobjAfter = text.indexOf("endobj", afterStream);
      end = endobjAfter >= 0 ? endobjAfter + 6 : afterStream;
    } else {
      dict = text.slice(bodyStart, endobj);
      end = endobj + 6;
    }
    objects.set(id, { id, dict, stream: data });
    coveredUntil = end;
    regex.lastIndex = end;
  }

  // Compressed object streams (PDF 1.5+).
  for (const object of [...objects.values()]) {
    if (!/\/Type\s*\/ObjStm\b/.test(object.dict) || !object.stream) continue;
    const decoded = inflate(object.stream);
    if (!decoded) continue;
    const content = decoded.toString("latin1");
    const n = Number(object.dict.match(/\/N\s+(\d+)/)?.[1] ?? 0);
    const first = Number(object.dict.match(/\/First\s+(\d+)/)?.[1] ?? 0);
    const header = content.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i < n; i += 1) {
      const number = header[i * 2];
      const offset = header[i * 2 + 1];
      const nextOffset = i + 1 < n ? header[(i + 1) * 2 + 1] : content.length - first;
      if (!Number.isFinite(number) || !Number.isFinite(offset)) continue;
      if (!objects.has(number)) {
        objects.set(number, {
          id: number,
          dict: content.slice(first + offset, first + nextOffset),
          stream: null,
        });
      }
    }
  }
  return objects;
}

function dictValue(dict, key) {
  if (!dict) return null;
  const index = dict.search(new RegExp(`/${key}(?![A-Za-z0-9])`));
  if (index < 0) return null;
  let i = index + key.length + 1;
  while (i < dict.length && /\s/.test(dict[i])) i += 1;
  const start = i;
  if (dict.startsWith("<<", i)) {
    let depth = 0;
    for (; i < dict.length - 1; i += 1) {
      if (dict.startsWith("<<", i)) {
        depth += 1;
        i += 1;
      } else if (dict.startsWith(">>", i)) {
        depth -= 1;
        i += 1;
        if (depth === 0) return { type: "dict", raw: dict.slice(start + 2, i - 1) };
      }
    }
    return null;
  }
  if (dict[i] === "[") {
    let depth = 0;
    for (; i < dict.length; i += 1) {
      if (dict[i] === "[") depth += 1;
      else if (dict[i] === "]") {
        depth -= 1;
        if (depth === 0) return { type: "array", raw: dict.slice(start + 1, i) };
      }
    }
    return null;
  }
  if (dict[i] === "/") {
    i += 1;
    const valueStart = i;
    while (i < dict.length && !/[\s[\]<>()/]/.test(dict[i])) i += 1;
    return { type: "name", value: dict.slice(valueStart, i) };
  }
  const rest = dict.slice(start);
  const ref = rest.match(/^(\d+)\s+(\d+)\s+R\b/);
  if (ref) return { type: "ref", id: Number(ref[1]) };
  const token = rest.match(/^[^\s[\]<>()/]+/);
  return { type: "token", value: token ? token[0] : "" };
}

function resolveDict(objects, value) {
  if (!value) return null;
  if (value.type === "dict") return value.raw;
  if (value.type === "ref") return objects.get(value.id)?.dict ?? null;
  return null;
}

function hexToUnicode(hex) {
  let clean = String(hex).replace(/\s+/g, "");
  if (clean.length % 2) clean += "0";
  const bytes = Buffer.from(clean, "hex");
  if (bytes.length >= 2) {
    const swapped = Buffer.from(bytes);
    for (let i = 0; i + 1 < swapped.length; i += 2) {
      const temp = swapped[i];
      swapped[i] = swapped[i + 1];
      swapped[i + 1] = temp;
    }
    return swapped.toString("utf16le").replace(/^\uFEFF/, "").replace(/\u0000/g, "");
  }
  return bytes.toString("latin1");
}

function parseCMap(text) {
  const map = new Map();
  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      map.set(parseInt(pair[1], 16), hexToUnicode(pair[2]));
    }
  }
  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const body = block[1];
    for (const match of body.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([\s\S]*?)\]/g)) {
      const lo = parseInt(match[1], 16);
      const hi = parseInt(match[2], 16);
      const targets = [...match[3].matchAll(/<([0-9A-Fa-f]+)>/g)].map((entry) => hexToUnicode(entry[1]));
      for (let code = lo; code <= hi && code - lo < targets.length; code += 1) {
        map.set(code, targets[code - lo]);
      }
    }
    for (const match of body.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>(?!\s*\[)/g)) {
      const lo = parseInt(match[1], 16);
      const hi = parseInt(match[2], 16);
      const source = match[3].replace(/\s+/g, "");
      const start = parseInt(source, 16);
      const width = Math.max(1, Math.floor(source.length / 4));
      for (let code = lo; code <= hi && code - lo < 65536; code += 1) {
        const target = start + (code - lo);
        map.set(code, hexToUnicode(target.toString(16).padStart(width * 4, "0")));
      }
    }
  }
  return map;
}

function parseNumbers(raw, fallback = []) {
  const numbers = [...String(raw ?? "").matchAll(/[+-]?(?:\d+\.?\d*|\.\d+)/g)].map((match) =>
    Number(match[0]),
  );
  return numbers.length ? numbers : fallback;
}

function buildFont(objects, fontId) {
  const fontObject = objects.get(fontId);
  if (!fontObject) return null;
  const dict = fontObject.dict;
  const subtype = dictValue(dict, "Subtype")?.value ?? "";
  const twoByte = subtype === "Type0" || /\/Identity-[HV]/.test(dict);
  let cmap = new Map();
  const toUnicode = dictValue(dict, "ToUnicode");
  if (toUnicode?.type === "ref") {
    const cmapObject = objects.get(toUnicode.id);
    if (cmapObject?.stream) {
      const decoded = inflate(cmapObject.stream);
      if (decoded) cmap = parseCMap(decoded.toString("latin1"));
    }
  }
  let firstChar = 0;
  let widths = [];
  let defaultWidth = 500;
  const widthsByCode = new Map();
  if (twoByte) {
    defaultWidth = 1000;
    const descendants = dictValue(dict, "DescendantFonts");
    const descendantRef = descendants?.raw?.match(/(\d+)\s+\d+\s+R/);
    const descendant = descendantRef ? objects.get(Number(descendantRef[1])) : null;
    if (descendant) {
      const dw = dictValue(descendant.dict, "DW");
      if (dw?.type === "token") defaultWidth = Number(dw.value) || defaultWidth;
      const wValue = dictValue(descendant.dict, "W");
      if (wValue?.type === "array") {
        const parts = wValue.raw.match(/\[|\]|[+-]?(?:\d+\.?\d*|\.\d+)/g) ?? [];
        let index = 0;
        while (index < parts.length) {
          const first = Number(parts[index]);
          index += 1;
          if (parts[index] === "[") {
            index += 1;
            let code = first;
            while (index < parts.length && parts[index] !== "]") {
              widthsByCode.set(code, Number(parts[index]));
              code += 1;
              index += 1;
            }
            index += 1;
          } else {
            const last = Number(parts[index]);
            const width = Number(parts[index + 1]);
            index += 2;
            for (let code = first; code <= last && code - first < 65536; code += 1) {
              widthsByCode.set(code, width);
            }
          }
        }
      }
    }
  } else {
    const first = dictValue(dict, "FirstChar");
    if (first?.type === "token") firstChar = Number(first.value);
    const widthsValue = dictValue(dict, "Widths");
    if (widthsValue?.type === "array") widths = parseNumbers(widthsValue.raw);
  }
  return { twoByte, cmap, firstChar, widths, widthsByCode, defaultWidth };
}

function buildFonts(objects, resources) {
  const fonts = new Map();
  if (!resources) return fonts;
  const fontDict = resolveDict(objects, dictValue(resources, "Font"));
  if (!fontDict) return fonts;
  for (const match of fontDict.matchAll(/\/([^\s[\]<>()/]+)\s+(\d+)\s+\d+\s+R/g)) {
    const font = buildFont(objects, Number(match[2]));
    if (font) fonts.set(match[1], font);
  }
  return fonts;
}

/** Decode the bytes of a PDF string with the active font's CMap. */
export function decodePdfString(bytes, font) {
  if (!font) return WIN_ANSI.decode(bytes);
  let out = "";
  if (font.twoByte) {
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      out += font.cmap.get(code) ?? "";
    }
  } else {
    for (const byte of bytes) {
      if (font.cmap.has(byte)) out += font.cmap.get(byte);
      else out += WIN_ANSI.decode(Uint8Array.of(byte));
    }
  }
  return out;
}

function textWidth(text, bytes, font, fontSize, charSpacing, wordSpacing, hScale) {
  let width = 0;
  if (font?.twoByte) {
    let textIndex = 0;
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      const glyph = font.widthsByCode.get(code) ?? font.defaultWidth;
      width += (glyph / 1000) * fontSize + charSpacing + (text[textIndex] === " " ? wordSpacing : 0);
      textIndex += 1;
    }
  } else if (font && font.widths.length > 0) {
    for (let i = 0; i < bytes.length; i += 1) {
      const glyph = font.widths[bytes[i] - font.firstChar] ?? 500;
      width += (glyph / 1000) * fontSize + charSpacing + (text[i] === " " ? wordSpacing : 0);
    }
  } else {
    for (let i = 0; i < text.length; i += 1) {
      width += fontSize * 0.5 + charSpacing + (text[i] === " " ? wordSpacing : 0);
    }
  }
  return width * hScale;
}

function tokenize(content) {
  const tokens = [];
  let i = 0;
  const n = content.length;
  const isWs = (c) => c === " " || c === "\t" || c === "\n" || c === "\f" || c === "\r" || c === "\0";
  const isDelim = (c) => isWs(c) || "()<>[]{}/%".includes(c);
  while (i < n) {
    const c = content[i];
    if (isWs(c)) {
      i += 1;
      continue;
    }
    if (c === "%") {
      while (i < n && content[i] !== "\n" && content[i] !== "\r") i += 1;
      continue;
    }
    if (c === "(") {
      i += 1;
      let depth = 1;
      const bytes = [];
      while (i < n && depth > 0) {
        const ch = content[i];
        if (ch === "\\") {
          i += 1;
          const esc = content[i];
          const simple = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 };
          if (esc in simple) {
            bytes.push(simple[esc]);
            i += 1;
          } else if (esc === "\r") {
            i += 1;
            if (content[i] === "\n") i += 1;
          } else if (esc === "\n") {
            i += 1;
          } else if (/[0-7]/.test(esc)) {
            let oct = "";
            while (oct.length < 3 && /[0-7]/.test(content[i])) {
              oct += content[i];
              i += 1;
            }
            bytes.push(parseInt(oct, 8) & 0xff);
          } else {
            if (esc !== undefined) bytes.push(esc.charCodeAt(0));
            i += 1;
          }
        } else if (ch === "(") {
          depth += 1;
          bytes.push(40);
          i += 1;
        } else if (ch === ")") {
          depth -= 1;
          if (depth > 0) bytes.push(41);
          i += 1;
        } else {
          bytes.push(content.charCodeAt(i) & 0xff);
          i += 1;
        }
      }
      tokens.push({ type: "string", bytes: Uint8Array.from(bytes) });
      continue;
    }
    if (c === "<") {
      if (content[i + 1] === "<") {
        tokens.push({ type: "dictStart" });
        i += 2;
        continue;
      }
      const end = content.indexOf(">", i + 1);
      if (end < 0) break;
      let hex = content.slice(i + 1, end).replace(/\s+/g, "");
      if (hex.length % 2) hex += "0";
      tokens.push({ type: "string", bytes: Uint8Array.from(Buffer.from(hex, "hex")) });
      i = end + 1;
      continue;
    }
    if (c === ">") {
      if (content[i + 1] === ">") {
        tokens.push({ type: "dictEnd" });
        i += 2;
        continue;
      }
      i += 1;
      continue;
    }
    if (c === "[" || c === "]") {
      tokens.push({ type: c === "[" ? "arrayStart" : "arrayEnd" });
      i += 1;
      continue;
    }
    if (c === "/") {
      i += 1;
      const start = i;
      while (i < n && !isDelim(content[i])) i += 1;
      const raw = content
        .slice(start, i)
        .replace(/#([0-9A-Fa-f]{2})/g, (_match, hex) => String.fromCharCode(parseInt(hex, 16)));
      tokens.push({ type: "name", value: raw });
      continue;
    }
    if (c === "{" || c === "}") {
      i += 1;
      continue;
    }
    if (/[0-9+\-.]/.test(c)) {
      const start = i;
      i += 1;
      while (i < n && /[0-9.]/.test(content[i])) i += 1;
      tokens.push({ type: "number", value: Number(content.slice(start, i)) });
      continue;
    }
    const start = i;
    while (i < n && !isDelim(content[i])) i += 1;
    if (i === start) {
      i += 1;
      continue;
    }
    tokens.push({ type: "operator", value: content.slice(start, i) });
  }
  return tokens;
}

function interpretStream(objects, content, resources, initialCtm, pageItems, shared, depth = 0) {
  if (depth > 6) return;
  const tokens = tokenize(content);
  const stack = [];
  let ctm = [...initialCtm];
  let tm = [...IDENTITY];
  let tlm = [...IDENTITY];
  let font = shared.font ?? null;
  let fontSize = shared.fontSize ?? 12;
  let leading = 0;
  let charSpacing = 0;
  let wordSpacing = 0;
  let hScale = 1;
  const gsStack = [];
  let resourceStack = resources;
  let fonts = shared.getFonts(resources);

  const showString = (bytes) => {
    const text = decodePdfString(bytes, font);
    const m = multiplyMatrix(tm, ctm);
    const x = m[4];
    const y = m[5];
    const sx = Math.hypot(m[0], m[1]);
    const sy = Math.hypot(m[2], m[3]);
    const widthText = textWidth(text, bytes, font, fontSize, charSpacing, wordSpacing, hScale);
    const width = widthText * sx;
    const size = fontSize * (sy || sx || 1);
    if (text.length > 0) {
      pageItems.push({ text, x, y, width, fontSize: size, seq: pageItems.length });
    }
    tm = multiplyMatrix([1, 0, 0, 1, widthText, 0], tm);
  };

  for (let ti = 0; ti < tokens.length; ti += 1) {
    const token = tokens[ti];
    if (token.type === "arrayStart") {
      const arr = [];
      ti += 1;
      while (ti < tokens.length && tokens[ti].type !== "arrayEnd") {
        arr.push(tokens[ti]);
        ti += 1;
      }
      stack.push({ type: "array", items: arr });
      continue;
    }
    if (token.type === "operator") {
      const op = token.value;
      const pop = () => stack.pop();
      switch (op) {
        case "q":
          gsStack.push({
            ctm: [...ctm],
            font,
            fontSize,
            leading,
            charSpacing,
            wordSpacing,
            hScale,
            resources: resourceStack,
          });
          break;
        case "Q": {
          const saved = gsStack.pop();
          if (saved) {
            ctm = saved.ctm;
            font = saved.font;
            fontSize = saved.fontSize;
            leading = saved.leading;
            charSpacing = saved.charSpacing;
            wordSpacing = saved.wordSpacing;
            hScale = saved.hScale;
            resourceStack = saved.resources;
            fonts = shared.getFonts(resourceStack);
          }
          break;
        }
        case "cm": {
          const values = stack.splice(-6).map((entry) => entry.value);
          if (values.length === 6) ctm = multiplyMatrix(values, ctm);
          break;
        }
        case "BT":
          tm = [...IDENTITY];
          tlm = [...IDENTITY];
          break;
        case "ET":
          break;
        case "Tf": {
          const size = pop();
          const name = pop();
          fontSize = size?.value ?? fontSize;
          font = fonts.get(name?.value) ?? null;
          break;
        }
        case "Tm": {
          const values = stack.splice(-6).map((entry) => entry.value);
          if (values.length === 6) {
            tm = values;
            tlm = [...values];
          }
          break;
        }
        case "Td":
        case "TD": {
          const ty = pop()?.value ?? 0;
          const tx = pop()?.value ?? 0;
          if (op === "TD") leading = -ty;
          tlm = multiplyMatrix([1, 0, 0, 1, tx, ty], tlm);
          tm = [...tlm];
          break;
        }
        case "T*":
          tlm = multiplyMatrix([1, 0, 0, 1, 0, -leading], tlm);
          tm = [...tlm];
          break;
        case "TL":
          leading = pop()?.value ?? leading;
          break;
        case "Tc":
          charSpacing = pop()?.value ?? charSpacing;
          break;
        case "Tw":
          wordSpacing = pop()?.value ?? wordSpacing;
          break;
        case "Tz":
          hScale = (pop()?.value ?? 100) / 100;
          break;
        case "Ts":
          pop();
          break;
        case "Tj": {
          const value = pop();
          if (value?.type === "string") showString(value.bytes);
          break;
        }
        case "'": {
          const value = pop();
          tlm = multiplyMatrix([1, 0, 0, 1, 0, -leading], tlm);
          tm = [...tlm];
          if (value?.type === "string") showString(value.bytes);
          break;
        }
        case '"': {
          const value = pop();
          charSpacing = pop()?.value ?? charSpacing;
          wordSpacing = pop()?.value ?? wordSpacing;
          tlm = multiplyMatrix([1, 0, 0, 1, 0, -leading], tlm);
          tm = [...tlm];
          if (value?.type === "string") showString(value.bytes);
          break;
        }
        case "TJ": {
          const value = pop();
          if (value?.type === "array") {
            for (const item of value.items) {
              if (item.type === "string") showString(item.bytes);
              else if (item.type === "number") {
                const shift = (-item.value / 1000) * fontSize * hScale;
                tm = multiplyMatrix([1, 0, 0, 1, shift, 0], tm);
              }
            }
          }
          break;
        }
        case "Do": {
          const name = pop();
          if (!name || name.type !== "name") break;
          const xobjects = resolveDict(objects, dictValue(resourceStack, "XObject"));
          if (!xobjects) break;
          const escaped = name.value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const refMatch = xobjects.match(new RegExp(`/${escaped}\\s+(\\d+)\\s+\\d+\\s+R`));
          if (!refMatch) break;
          const xo = objects.get(Number(refMatch[1]));
          if (!xo || !/\/Subtype\s*\/Form\b/.test(xo.dict) || !xo.stream) break;
          const decoded = inflate(xo.stream);
          if (!decoded) break;
          const matrixValue = dictValue(xo.dict, "Matrix");
          const formMatrix = matrixValue?.type === "array" ? parseNumbers(matrixValue.raw, IDENTITY) : IDENTITY;
          const formResources = resolveDict(objects, dictValue(xo.dict, "Resources")) ?? resourceStack;
          const formCtm = multiplyMatrix(formMatrix, ctm);
          interpretStream(
            objects,
            decoded.toString("latin1"),
            formResources,
            formCtm,
            pageItems,
            shared,
            depth + 1,
          );
          break;
        }
        case "BI":
          while (ti < tokens.length && !(tokens[ti].type === "operator" && tokens[ti].value === "EI")) {
            ti += 1;
          }
          break;
        default:
          stack.length = 0;
          break;
      }
      if (!["Tj", "TJ", "'", '"'].includes(op)) stack.length = 0;
      continue;
    }
    if (token.type === "number" || token.type === "name" || token.type === "string") {
      stack.push(token);
    }
  }
}

/** Return each page's positioned text runs in drawing order. */
export function extractPdfPages(buffer) {
  const objects = parsePdfObjects(buffer);
  let pageIds = [];
  const catalog = [...objects.values()].find((object) => /\/Type\s*\/Catalog\b/.test(object.dict));
  const pagesRef = catalog ? dictValue(catalog.dict, "Pages") : null;
  const visit = (id, depth = 0) => {
    if (depth > 8) return;
    const node = objects.get(id);
    if (!node) return;
    if (/\/Type\s*\/Pages\b/.test(node.dict)) {
      const kids = dictValue(node.dict, "Kids");
      if (kids?.type === "array") {
        for (const match of kids.raw.matchAll(/(\d+)\s+\d+\s+R/g)) visit(Number(match[1]), depth + 1);
      }
    } else if (/\/Type\s*\/Page\b/.test(node.dict)) {
      pageIds.push(id);
    }
  };
  if (pagesRef?.type === "ref") visit(pagesRef.id);
  if (pageIds.length === 0) {
    pageIds = [...objects.values()]
      .filter((object) => /\/Type\s*\/Page\b/.test(object.dict))
      .map((object) => object.id);
  }

  const fontCache = new Map();
  const getFonts = (resources) => {
    const key = resources ?? "";
    if (!fontCache.has(key)) fontCache.set(key, buildFonts(objects, resources));
    return fontCache.get(key);
  };

  const pages = [];
  for (const id of pageIds) {
    const page = objects.get(id);
    let resources = resolveDict(objects, dictValue(page.dict, "Resources"));
    let parentId = dictValue(page.dict, "Parent")?.id;
    let guard = 0;
    while (!resources && parentId && guard < 10) {
      const parent = objects.get(parentId);
      resources = resolveDict(objects, dictValue(parent?.dict ?? "", "Resources"));
      parentId = dictValue(parent?.dict ?? "", "Parent")?.id;
      guard += 1;
    }
    const contentsValue = dictValue(page.dict, "Contents");
    const contentIds = [];
    if (contentsValue?.type === "ref") contentIds.push(contentsValue.id);
    else if (contentsValue?.type === "array") {
      for (const match of contentsValue.raw.matchAll(/(\d+)\s+\d+\s+R/g)) contentIds.push(Number(match[1]));
    }
    const parts = [];
    for (const contentId of contentIds) {
      const contentObject = objects.get(contentId);
      if (!contentObject?.stream) continue;
      const decoded = inflate(contentObject.stream);
      if (decoded) parts.push(decoded.toString("latin1"));
    }
    const items = [];
    interpretStream(
      objects,
      parts.join("\n"),
      resources,
      [...IDENTITY],
      items,
      { font: null, fontSize: 12, getFonts },
      0,
    );
    pages.push({ items });
  }
  return pages;
}

/** Group positioned runs into visual lines, ordered by first appearance. */
export function groupPdfLines(items, tolerance = 3) {
  const sorted = [...items].sort((a, b) => a.seq - b.seq);
  const lines = [];
  for (const item of sorted) {
    if (!item.text) continue;
    let line = lines.find(
      (candidate) => Math.abs(candidate.y - item.y) <= Math.max(tolerance, item.fontSize * 0.35),
    );
    if (!line) {
      line = { y: item.y, fontSize: item.fontSize, items: [], firstSeq: item.seq };
      lines.push(line);
    }
    line.items.push(item);
    line.y = (line.y * (line.items.length - 1) + item.y) / line.items.length;
    line.fontSize = Math.max(line.fontSize, item.fontSize);
  }
  for (const line of lines) line.items.sort((a, b) => a.x - b.x);
  // User-space y grows upward, so top-to-bottom reading order is y descending.
  lines.sort((a, b) => b.y - a.y || a.firstSeq - b.firstSeq);
  return lines.filter((line) => line.items.some((item) => item.text.trim()));
}

/**
 * Group a line's positioned runs into visual cells. A gap larger than
 * `gapFactor * fontSize` starts a new cell; smaller gaps become spaces.
 */
export function lineCells(line, gapFactor = 0.9) {
  const fontSize = line.fontSize || 12;
  const items = line.items.filter((item) => item.text.trim());
  const cells = [];
  let cell = null;
  let prevEnd = null;
  for (const item of items) {
    const gap = prevEnd === null ? Infinity : item.x - prevEnd;
    if (!cell || gap > Math.max(4, fontSize * gapFactor)) {
      cell = { text: item.text, x: item.x, end: item.x + item.width, items: [item] };
      cells.push(cell);
    } else {
      if (gap > fontSize * 0.16) cell.text += " ";
      cell.text += item.text;
      cell.end = Math.max(cell.end, item.x + item.width);
      cell.items.push(item);
    }
    prevEnd = item.x + item.width;
  }
  for (const entry of cells) entry.text = entry.text.replace(/\s+/g, " ").trim();
  return cells.filter((entry) => entry.text);
}

/** Header text with inferred spaces removed, for robust header matching. */
export function lineCompactText(line, gapFactor = 0.9) {
  return lineCells(line, gapFactor)
    .map((cell) => cell.text.replace(/\s+/g, ""))
    .join(" ");
}

/** Join a line's runs into text, adding a space where there is a visual gap. */
export function lineText(line, gapFactor = 0.8) {
  let text = "";
  let prevEnd = null;
  for (const item of line.items) {
    if (prevEnd !== null) {
      const gap = item.x - prevEnd;
      if (gap > Math.max(1.5, line.fontSize * gapFactor)) text += "  ";
      else if (gap > line.fontSize * 0.15) text += " ";
    }
    text += item.text;
    prevEnd = item.x + item.width;
  }
  return text.replace(/\s+/g, " ").trim();
}
