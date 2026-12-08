import type { GameDifficulty, SupportedLang } from "../../../shared/gameManifest";
export type { GameDifficulty, SupportedLang };

export interface StudentProfile {
  readonly firstName: string;
  readonly lastName: string;
  readonly group: string;
}

export interface LootItemStatus {
  readonly inEntrada: boolean;
  readonly inOrigin: boolean;
}

export interface MuralStatus {
  readonly inEntrada: boolean;
  readonly inOrigin: boolean;
}

export interface SignatureEntry {
  readonly path: string;
  readonly content: string;
}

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

export interface RawAuditSignature {
  readonly pathBase64: string;
  readonly contentBase64: string;
}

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

/** Subconjunto ligero del informe usado para el panel de hitos (comando STATUS, sin tar ni historial). */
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

export interface PosixManifestEntry {
  readonly path: string;
  readonly type: "file" | "dir" | "symlink";
  readonly mode: number;
  readonly linkTarget?: string;
}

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
  readonly integritySha256: string;
}

export interface ParsedSaveZip {
  readonly state: SavedGameStateJson;
  readonly restoredTarGzBytes: Uint8Array;
}
