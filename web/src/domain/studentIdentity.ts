import type { StudentProfile } from "./types";

const MAX_POSIX_USERNAME_LEN = 32;

/**
 * Cuentas y grupos de sistema presentes por defecto en Alpine Linux / POSIX
 * para evitar colisiones al renombrar la cuenta UID 1000 en la VM.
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
 * Deriva un nombre de usuario POSIX determinístico y seguro (`^[a-z_][a-z0-9_-]{0,31}$`)
 * a partir del nombre, apellidos y curso introducidos por el alumno.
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

export function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
