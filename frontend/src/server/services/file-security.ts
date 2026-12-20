/**
 * Shared input, upload, and file security validators for CP-74.
 * Enforces strict filename sanitization, MIME parameter normalization,
 * polyglot/binary magic-byte checks, strict base64 decoding, and CSV content safety.
 */

import { SCHEMA_LIMITS } from "../schemas.ts";
import { ServiceError } from "./service.types.ts";

const UNSAFE_FILENAME_CHARS = /[<>:"/\\|?*\u0000-\u001f\u007f]/;
const MIME_TOKEN_REGEX = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/;
const BASE64_REGEX = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

const DANGEROUS_DISALLOWED_EXTENSIONS = new Set([
  ".html",
  ".htm",
  ".xhtml",
  ".svg",
  ".xml",
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".jsx",
  ".tsx",
  ".php",
  ".jsp",
  ".asp",
  ".aspx",
  ".exe",
  ".dll",
  ".bat",
  ".cmd",
  ".ps1",
  ".sh",
  ".bash",
  ".msi",
  ".vbs",
  ".jar",
  ".zip",
]);

const ACTIVE_SCRIPT_CONTENT_PATTERNS: readonly RegExp[] = [
  /<\s*script\b/i,
  /<\s*iframe\b/i,
  /<\s*svg\b/i,
  /\bjavascript\s*:/i,
  /\bvbscript\s*:/i,
  /\bdata\s*:\s*text\/html\b/i,
];

const DANGEROUS_FORMULA_PATTERN =
  /^(?:=\s*[A-Za-z0-9_(@+-]|@[A-Za-z_]+\s*\(|[=+\-@]\s*(?:cmd|powershell|wscript|cscript|mshta|sh|bash|hyperlink|import\w+|webservice)\b|[=+\-@][^,\r\n]*\|[^,\r\n]*!)/i;

const DANGEROUS_PDF_ACTIONS: readonly string[] = [
  "/javascript",
  "/js",
  "/openaction",
  "/launch",
  "/richmedia",
  "/embeddedfile",
];

/** Normalizes `Content-Type` / MIME strings by stripping `; charset=...` parameters safely. */
export function normalizeMimeType(rawMimeType: string): string {
  const semiIndex = rawMimeType.indexOf(";");
  const base = (semiIndex >= 0 ? rawMimeType.slice(0, semiIndex) : rawMimeType)
    .trim()
    .toLowerCase();
  if (!MIME_TOKEN_REGEX.test(base)) {
    throw new ServiceError("UNSUPPORTED_MEDIA_TYPE", 415, "Malformed or unsupported MIME type.");
  }
  return base;
}

/** Extracts lowercase `.ext` from a filename without leading directories. */
export function getLowerExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf(".");
  return dotIndex > 0 ? fileName.slice(dotIndex).toLowerCase() : "";
}

/** Extracts safe basename and validates against traversal, control chars, and disallowed extensions. */
export function sanitizeAndValidateFileName(
  rawFileName: string,
  allowedExtensions: readonly string[]
): string {
  const raw = rawFileName.trim();
  if (raw.length === 0 || raw.length > 255) {
    throw new ServiceError(
      "VALIDATION_FAILED",
      422,
      "Uploaded filename must be between 1 and 255 characters."
    );
  }
  if (raw.includes("..") || /[<>|?*\u0000-\u001f\u007f]/.test(raw)) {
    throw new ServiceError(
      "VALIDATION_FAILED",
      422,
      "Uploaded filename contains disallowed path traversal or control characters."
    );
  }

  // Strip any browser/client directory prefix (e.g. "private/path/file.pdf" -> "file.pdf")
  const baseName = (raw.split(/[\\/]/).pop() ?? "").trim();
  if (baseName.length === 0 || UNSAFE_FILENAME_CHARS.test(baseName)) {
    throw new ServiceError(
      "VALIDATION_FAILED",
      422,
      "Uploaded filename contains disallowed characters."
    );
  }

  const ext = getLowerExtension(baseName);
  if (!ext || DANGEROUS_DISALLOWED_EXTENSIONS.has(ext) || !allowedExtensions.includes(ext)) {
    throw new ServiceError(
      "UNSUPPORTED_MEDIA_TYPE",
      415,
      `Unsupported file extension "${ext || "(none)"}". Allowed: ${allowedExtensions.join(", ")}.`
    );
  }

  return baseName;
}

/** Validates strict base64 syntax (after ignoring line breaks/whitespace) and decoded byte cap. */
export function decodeStrictBase64(rawBase64: string, maxDecodedBytes: number): Uint8Array {
  const compact = rawBase64.replace(/[\r\n\t ]+/g, "");
  if (compact.length === 0 || compact.length % 4 !== 0 || !BASE64_REGEX.test(compact)) {
    throw new ServiceError(
      "VALIDATION_FAILED",
      422,
      "Document base64Content is malformed or contains invalid characters."
    );
  }

  const estimatedBytes =
    (compact.length * 3) / 4 - (compact.endsWith("==") ? 2 : compact.endsWith("=") ? 1 : 0);
  if (estimatedBytes > maxDecodedBytes) {
    throw new ServiceError(
      "FILE_TOO_LARGE",
      413,
      `Decoded document exceeds maximum allowed size of ${maxDecodedBytes} bytes.`
    );
  }

  const decoded = Buffer.from(compact, "base64");
  if (decoded.byteLength > maxDecodedBytes) {
    throw new ServiceError(
      "FILE_TOO_LARGE",
      413,
      `Decoded document exceeds maximum allowed size of ${maxDecodedBytes} bytes.`
    );
  }
  return new Uint8Array(decoded);
}

/** Rejects binary bytes, dangerous control characters, and active script snippets in CSV text. */
export function assertSafeCsvText(content: string): void {
  if (content.includes("\0")) {
    throw new ServiceError(
      "UNSUPPORTED_MEDIA_TYPE",
      415,
      "Binary content is not allowed in CSV imports."
    );
  }

  for (let i = 0; i < content.length; i += 1) {
    const code = content.charCodeAt(i);
    if (
      (code >= 0x01 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f
    ) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        "CSV import contains unsupported control characters."
      );
    }
  }

  for (const pattern of ACTIVE_SCRIPT_CONTENT_PATTERNS) {
    if (pattern.test(content)) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        "CSV import contains disallowed active script or HTML content.",
        [
          {
            field: "content",
            ruleCode: "DANGEROUS_CONTENT",
            reason: "Active HTML, script tags, or executable URIs are rejected in imports.",
          },
        ]
      );
    }
  }
}

/** Rejects dangerous spreadsheet DDE/formula execution payloads inside individual CSV cells. */
export function assertSafeCsvCell(cellValue: string, lineNumber: number): void {
  if (DANGEROUS_FORMULA_PATTERN.test(cellValue)) {
    throw new ServiceError(
      "VALIDATION_FAILED",
      422,
      `CSV cell on line ${lineNumber} contains disallowed formula or command syntax.`,
      [
        {
          field: "content",
          ruleCode: "DANGEROUS_FORMULA_PAYLOAD",
          reason: `Line ${lineNumber} starts with an executable spreadsheet formula expression.`,
        },
      ]
    );
  }
}

function startsWithAsciiPrefix(bytes: Uint8Array, prefix: string): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[i] !== prefix.charCodeAt(i)) return false;
  }
  return true;
}

function hasDisallowedBinaryHeader(bytes: Uint8Array): boolean {
  // Windows PE (MZ), ELF binary, ZIP/Office archive, or Unix script shebang
  if (bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) return true;
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x7f &&
    bytes[1] === 0x45 &&
    bytes[2] === 0x4c &&
    bytes[3] === 0x46
  ) {
    return true;
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  ) {
    return true;
  }
  if (bytes.length >= 2 && bytes[0] === 0x23 && bytes[1] === 0x21) return true;

  const headText = Buffer.from(bytes.subarray(0, 512)).toString("utf8").trimStart().toLowerCase();
  return (
    headText.startsWith("<svg") ||
    headText.startsWith("<!doctype") ||
    headText.startsWith("<html") ||
    headText.startsWith("<script") ||
    headText.startsWith("<?xml") ||
    headText.startsWith("<?php")
  );
}

function hasValidMagicSignature(mimeType: string, bytes: Uint8Array): boolean {
  if (mimeType === "application/pdf") {
    return startsWithAsciiPrefix(bytes, "%PDF-");
  }
  if (mimeType === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/webp") {
    return (
      bytes.length >= 12 &&
      startsWithAsciiPrefix(bytes, "RIFF") &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

function containsActivePdfDirectives(bytes: Uint8Array): boolean {
  // Scan bounded ASCII view of PDF objects without backtracking regexes
  const text = Buffer.from(bytes).toString("latin1").toLowerCase();
  return DANGEROUS_PDF_ACTIONS.some((token) => {
    const idx = text.indexOf(token);
    if (idx === -1) return false;
    const after = text[idx + token.length];
    return after === undefined || /[\s/<\[(\]]/.test(after);
  });
}

/** Validates document byte bounds, magic signature, and anti-polyglot/active-content safety. */
export function assertSafeDocumentBinary(
  normalizedMimeType: string,
  safeFileName: string,
  bytes: Uint8Array
): void {
  if (bytes.byteLength === 0) {
    throw new ServiceError("VALIDATION_FAILED", 422, "Uploaded document cannot be empty.");
  }
  if (bytes.byteLength > SCHEMA_LIMITS.maxDocumentBytes) {
    throw new ServiceError(
      "FILE_TOO_LARGE",
      413,
      `Document exceeds maximum allowed size of ${SCHEMA_LIMITS.maxDocumentBytes} bytes.`
    );
  }

  if (hasDisallowedBinaryHeader(bytes) || !hasValidMagicSignature(normalizedMimeType, bytes)) {
    throw new ServiceError(
      "VALIDATION_FAILED",
      422,
      `Document "${safeFileName}" failed integrity check and appears corrupted or mismatched.`,
      [
        {
          field: "file",
          ruleCode: "CORRUPTED_DOCUMENT",
          reason: "Binary signature does not match declared PDF or image format.",
        },
      ]
    );
  }

  if (normalizedMimeType === "application/pdf" && containsActivePdfDirectives(bytes)) {
    throw new ServiceError(
      "VALIDATION_FAILED",
      422,
      `Document "${safeFileName}" contains active scripts or launch actions that are not permitted.`,
      [
        {
          field: "file",
          ruleCode: "DANGEROUS_DOCUMENT_CONTENT",
          reason:
            "PDF files containing JavaScript, Launch, OpenAction, or embedded files are rejected.",
        },
      ]
    );
  }

  if (normalizedMimeType.startsWith("image/")) {
    const sample = Buffer.from(bytes.subarray(0, 4096)).toString("latin1");
    if (ACTIVE_SCRIPT_CONTENT_PATTERNS.some((pattern) => pattern.test(sample))) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        `Document "${safeFileName}" contains embedded HTML or script markers.`,
        [
          {
            field: "file",
            ruleCode: "DANGEROUS_DOCUMENT_CONTENT",
            reason: "Polyglot image payloads containing HTML/script signatures are rejected.",
          },
        ]
      );
    }
  }
}
