/**
 * Student identity normalization and POSIX username derivation for the Alpine Linux VM.
 *
 * Ensures every student profile maps deterministically to a valid, non-colliding
 * POSIX account name used to rename the UID 1000 user inside the guest session.
 */

import type { StudentProfile } from "./types";

const MAX_POSIX_USERNAME_LEN = 32;

/**
 * Default Alpine Linux / POSIX system accounts and groups reserved to prevent
 * collisions when renaming the UID 1000 account inside the VM.
 */
const RESERVED_POSIX_NAMES = new Set([
  "root",
  "bin",
  "daemon",
  "adm",
  "lp",
  "sync",
  "shutdown",
  "halt",
  "mail",
  "news",
  "uucp",
  "operator",
  "man",
  "postmaster",
  "cron",
  "ftp",
  "sshd",
  "at",
  "squid",
  "xfs",
  "games",
  "cyrus",
  "vpopmail",
  "ntp",
  "smmsp",
  "guest",
  "nobody",
  "nogroup",
  "sys",
  "tty",
  "disk",
  "mem",
  "kmem",
  "wheel",
  "floppy",
  "console",
  "audio",
  "cdrom",
  "dialout",
  "tape",
  "video",
  "netdev",
  "readproc",
  "kvm",
  "shadow",
  "utmp",
  "users",
  "ping",
  "input",
  "nginx",
  "www-data",
  "klogd",
  "abuild",
]);

function normalizeNamePart(raw: string): string {
  return raw
    .replace(/[ºª]/g, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function normalizeGroupPart(raw: string): string {
  return raw
    .replace(/[ºª]/g, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/**
 * Derives a deterministic, POSIX-safe username (`^[a-z_][a-z0-9_-]{0,31}$`)
 * from the student's first name, last name, and class/group.
 *
 * Invariants:
 * - Strips ordinal indicators (`º`/`ª`) and diacritics before ASCII folding.
 * - Falls back to `"aventurero"` if all fields normalize to empty strings.
 * - Prefixes `"u_"` when the candidate starts with a digit or matches a reserved
 *   system account in `RESERVED_POSIX_NAMES`.
 * - Truncates to `MAX_POSIX_USERNAME_LEN` (32) and trims trailing underscores/hyphens.
 */
export function buildPosixUsername(student: StudentProfile): string {
  const parts = [
    normalizeNamePart(student.firstName),
    normalizeNamePart(student.lastName),
    normalizeGroupPart(student.group),
  ].filter((part) => part.length > 0);

  let candidate = parts.join("_") || "aventurero";

  if (!/^[a-z_]/.test(candidate)) {
    candidate = `u_${candidate}`;
  }

  candidate = candidate.slice(0, MAX_POSIX_USERNAME_LEN).replace(/[_-]+$/g, "");
  if (!candidate) {
    candidate = "aventurero";
  }

  if (RESERVED_POSIX_NAMES.has(candidate)) {
    candidate = `u_${candidate}`.slice(0, MAX_POSIX_USERNAME_LEN).replace(/[_-]+$/g, "");
  }

  return candidate;
}

/** Escapes all `RegExp` metacharacters so `literal` matches verbatim. */
export function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
