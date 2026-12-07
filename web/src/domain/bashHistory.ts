/**
 * Extrae la secuencia de comandos de `.bash_history` omitiendo líneas vacías
 * y marcas de tiempo UNIX de `HISTTIMEFORMAT` (`#<timestamp>`).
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
