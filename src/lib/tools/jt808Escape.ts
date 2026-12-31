import { bytesToHex, escapeJT808, hex2, hexToBytes, unescapeJT808, xorChecksum } from "../bytes";

export interface EscapeReplacement {
  offset: number;
  from: string;
  to: string;
}

export interface EscapeResult {
  ok: true;
  outputHex: string;
  inputBytes: number;
  outputBytes: number;
  replacements: EscapeReplacement[];
  bccHex: string;
  bccValid?: boolean;
  strippedDelimiters: boolean;
}

export function runJt808Escape(
  rawInput: string,
  mode: "escape" | "unescape",
  wrapDelimiters = true,
): EscapeResult | { ok: false; error: string } {
  let bytes: Uint8Array;
  try {
    bytes = hexToBytes(rawInput);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (bytes.length === 0) return { ok: false, error: "Paste hex bytes to escape or unescape." };

  let strippedDelimiters = false;
  let work = bytes;
  if (work.length >= 2 && work[0] === 0x7e && work[work.length - 1] === 0x7e) {
    work = work.slice(1, work.length - 1);
    strippedDelimiters = true;
  }

  const replacements: EscapeReplacement[] = [];

  if (mode === "escape") {
    for (let i = 0; i < work.length; i++) {
      if (work[i] === 0x7e) replacements.push({ offset: i, from: "7E", to: "7D 02" });
      else if (work[i] === 0x7d) replacements.push({ offset: i, from: "7D", to: "7D 01" });
    }
    const { bytes: escaped } = escapeJT808(work);
    const out = wrapDelimiters ? new Uint8Array([0x7e, ...escaped, 0x7e]) : escaped;
    const bcc = work.length > 0 ? xorChecksum(work) : 0;
    return {
      ok: true,
      outputHex: bytesToHex(out, " "),
      inputBytes: bytes.length,
      outputBytes: out.length,
      replacements,
      bccHex: `0x${hex2(bcc)}`,
      strippedDelimiters,
    };
  }

  for (let i = 0; i < work.length - 1; i++) {
    if (work[i] === 0x7d && work[i + 1] === 0x02) {
      replacements.push({ offset: i, from: "7D 02", to: "7E" });
      i++;
    } else if (work[i] === 0x7d && work[i + 1] === 0x01) {
      replacements.push({ offset: i, from: "7D 01", to: "7D" });
      i++;
    }
  }
  const { bytes: unescaped } = unescapeJT808(work);
  let bcc = 0;
  let bccValid: boolean | undefined;
  if (unescaped.length >= 2) {
    bcc = xorChecksum(unescaped, 0, unescaped.length - 1);
    bccValid = bcc === unescaped[unescaped.length - 1];
  }
  const out = wrapDelimiters ? new Uint8Array([0x7e, ...unescaped, 0x7e]) : unescaped;
  return {
    ok: true,
    outputHex: bytesToHex(out, " "),
    inputBytes: bytes.length,
    outputBytes: out.length,
    replacements,
    bccHex: `0x${hex2(bcc)}`,
    bccValid,
    strippedDelimiters,
  };
}
