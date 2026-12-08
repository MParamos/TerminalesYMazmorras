/**
 * Parser for Bash command history files (`.bash_history`) captured from the VM.
 *
 * Used by both the audit pipeline and the grading view to display a clean,
 * ordered list of student commands without timestamp metadata lines.
 */

/**
 * Extracts the ordered list of executed commands from raw `.bash_history` content,
 * stripping blank lines and UNIX epoch timestamp comments emitted by `HISTTIMEFORMAT`
 * (`#<9+ digits>`).
 */
export function parseBashHistoryCommands(rawHistory: string): string[] {
  const commands: string[] = [];
  for (const line of rawHistory.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^#\d{9,}$/.test(trimmed)) continue;
    commands.push(trimmed);
  }
  return commands;
}
