/**
 * Core domain types shared across the VM audit bridge, offline save evaluator,
 * progress checklist, submission report formatter, and `.zip` persistence codec.
 */

import type { GameDifficulty, SupportedLang } from "../../../shared/gameManifest";
export type { GameDifficulty, SupportedLang };

/** Student identification entered at session start and embedded in save/report artifacts. */
export interface StudentProfile {
  readonly firstName: string;
  readonly lastName: string;
  readonly group: string;
}

/** Location flags for a Hard-mode loot file (completed only when moved: `inEntrada && !inOrigin`). */
export interface LootItemStatus {
  readonly inEntrada: boolean;
  readonly inOrigin: boolean;
}

/** Location flags for the Hard-mode wall message (completed only when copied: `inEntrada && inOrigin`). */
export interface MuralStatus {
  readonly inEntrada: boolean;
  readonly inOrigin: boolean;
}

/** Discovered student signature file with its entrance-relative path and decoded UTF-8 body. */
export interface SignatureEntry {
  readonly path: string;
  readonly content: string;
}

/** Completion flags for the 10 guided Easy-mode objectives. */
export interface EasyMilestoneStatus {
  readonly trampaEliminada: boolean;
  readonly refugioCreado: boolean;
  readonly salaVaciaEliminada: boolean;
  readonly cofreAbierto: boolean;
  readonly cuadroCopiado: boolean;
  readonly llaveMovida: boolean;
  readonly secretoVisible: boolean;
  readonly claveCreada: boolean;
  readonly firmaCreada: boolean;
  readonly guardianCompletado: boolean;
}

/** Completion flags for exploration, combat, inventory, portal, signature, and robot milestones in Hard mode. */
export interface MilestoneStatus {
  readonly capillaVisible: boolean;
  readonly bovedaVisible: boolean;
  readonly notaVisible: boolean;
  readonly estatuaDestruida: boolean;
  readonly monstruoDerrotado: boolean;
  readonly orbe2Creado: boolean;
  readonly orbe3Creado: boolean;
  readonly pocionCopiada: boolean;
  readonly tamborEliminado: boolean;
  readonly magoOscuro: boolean;
  readonly fosoFin: boolean;
  readonly armaduraCreada: boolean;
  readonly portalCamara: boolean;
  readonly portalGrieta: boolean;
  readonly firmaBiblioteca: boolean;
  readonly firmaLaboratorio: boolean;
  readonly firmaFoso: boolean;
  readonly haraposRecogidos: boolean;
  readonly pinguinoAlimentado: boolean;
  readonly vidrioBendecido: boolean;
  readonly robotEnsamblado: boolean;
  readonly robotDerrotado: boolean;
  readonly robotMataAlumno: boolean;
}

/** Base64-encoded signature payload transmitted over the serial control channel (`ttyS1`). */
export interface RawAuditSignature {
  readonly pathBase64: string;
  readonly contentBase64: string;
}

/**
 * Wire-format JSON payload emitted by the guest VM audit daemon before base64 decoding.
 * Supports both base64-encoded and plain room fields for backward compatibility across VM images.
 */
export interface RawAuditReport {
  readonly difficulty?: GameDifficulty;
  readonly lang?: SupportedLang;
  readonly currentRoomBase64?: string;
  readonly visitedRoomsBase64?: readonly string[];
  readonly currentRoom?: string;
  readonly visitedRooms?: readonly string[];
  readonly loot: {
    readonly loot_1: LootItemStatus;
    readonly loot_2: LootItemStatus;
    readonly loot_3: LootItemStatus;
    readonly loot_4: LootItemStatus;
  };
  readonly mural: MuralStatus;
  readonly bombsRemainingBase64: readonly string[];
  readonly signatures: readonly RawAuditSignature[];
  readonly milestones: MilestoneStatus;
  readonly easyMilestones?: EasyMilestoneStatus;
  readonly treeBase64: string;
  readonly historyBase64: string;
  readonly sessionEnvBase64: string;
  readonly checkpointTarGzBase64: string;
}

/** Lightweight subset of the audit report used by the live progress HUD (`STATUS` command, without tar or history). */
export interface ProgressSnapshot {
  readonly difficulty?: GameDifficulty;
  readonly lang?: SupportedLang;
  readonly currentRoom?: string;
  readonly visitedRooms?: readonly string[];
  readonly loot: RawAuditReport["loot"];
  readonly mural: MuralStatus;
  readonly bombsRemaining: readonly string[];
  readonly signatures: readonly SignatureEntry[];
  readonly milestones: MilestoneStatus;
  readonly easyMilestones?: EasyMilestoneStatus;
}

/** Fully decoded VM audit report including directory tree, command history, session env, and `.tar.gz` checkpoint. */
export interface AuditReport {
  readonly difficulty?: GameDifficulty;
  readonly lang?: SupportedLang;
  readonly currentRoom?: string;
  readonly visitedRooms?: readonly string[];
  readonly loot: RawAuditReport["loot"];
  readonly mural: MuralStatus;
  readonly bombsRemaining: readonly string[];
  readonly signatures: readonly SignatureEntry[];
  readonly milestones: MilestoneStatus;
  readonly easyMilestones?: EasyMilestoneStatus;
  readonly treeText: string;
  readonly historyCommands: readonly string[];
  readonly rawHistoryText: string;
  readonly sessionEnvText: string;
  readonly checkpointTarGzBytes: Uint8Array;
}

/** Single filesystem metadata record stored in `partida/estado.json` to preserve POSIX modes and symlinks across ZIP round-trips. */
export interface PosixManifestEntry {
  /** Path relative to the entrance directory (`""` for the entrance root itself). */
  readonly path: string;
  readonly type: "file" | "dir" | "symlink";
  /** POSIX permission bits (e.g., `0o755`, `0o644`). */
  readonly mode: number;
  readonly linkTarget?: string;
}

/** Schema of `partida/estado.json` stored inside every saved `.zip` archive. */
export interface SavedGameStateJson {
  readonly formatVersion: 1;
  readonly app: "Terminales y Mazmorras";
  readonly difficulty?: GameDifficulty;
  readonly lang?: SupportedLang;
  readonly student: StudentProfile;
  readonly posixUsername?: string;
  readonly sessionStartedAtIso: string;
  readonly savedAtIso: string;
  readonly priorTranscript: string;
  readonly posixManifest: readonly PosixManifestEntry[];
  /** SHA-256 hex digest covering metadata, history, session env, visited rooms, and all game file contents. */
  readonly integritySha256: string;
}

/** Validated save archive ready to be restored into the Alpine Linux VM. */
export interface ParsedSaveZip {
  readonly state: SavedGameStateJson;
  /** Reconstructed POSIX `.tar.gz` payload preserving executable bits and symlinks for `ttyS1` restoration. */
  readonly restoredTarGzBytes: Uint8Array;
}
