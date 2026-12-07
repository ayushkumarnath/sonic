import { constants, existsSync, lstatSync, readdirSync, statSync, accessSync } from "node:fs";
import { open, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { Player } from "./player.js";
import { VERSION, PAUSE_KEY, NEXT_SONG_KEY, PREVIOUS_SONG_KEY, QUIT_KEY, SKIP_BACKWARD_KEY, SKIP_FORWARD_KEY, SKIP_LENGTH_MS } from "./settings.js";
import type { PlayerOptions } from "./models.js";

export class CLIError extends Error {}
export const INSTANCE_LOCK_PATH = `/tmp/sonic-${process.getuid?.() ?? 0}.lock`;

export function printHelp(): void {
  console.log(`SONIC - Terminal Music Player\n\nUsage:\n\tsonic <file>\n\tsonic -f <folder>\n\tsonic <file> [-l]\n\tsonic -f <folder> [-l]\n\nOptions:\n\t-h, --help             Show help\n\t-l, --loop             Loop song or playlist\n\t-f, --play-folder      Play songs from the specified folder\n\t-v, --version          Show version info\n\nControls:\n\t${PAUSE_KEY} Pause/Play music\n\t${NEXT_SONG_KEY} Next song\n\t${PREVIOUS_SONG_KEY} Previous song\n\t${SKIP_BACKWARD_KEY} Seek backward ${SKIP_LENGTH_MS / 1000} seconds\n\t${SKIP_FORWARD_KEY} Seek forward ${SKIP_LENGTH_MS / 1000} seconds\n\t${QUIT_KEY} Quit`);
}

export function parseArguments(args: string[]): PlayerOptions | null {
  let loopEnabled = false, filePath: string | null = null, folderPath: string | null = null;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "-h" || arg === "--help") { printHelp(); return null; }
    if (arg === "-v" || arg === "--version") { console.log(`SONIC v${VERSION}`); return null; }
    if (arg === "-l" || arg === "--loop") loopEnabled = true;
    else if (arg === "-f" || arg === "--play-folder") {
      const value = args[++i];
      if (!value) throw new CLIError(`'${arg}' requires a folder`);
      if (folderPath !== null) throw new CLIError("play-folder may only be specified once");
      folderPath = path.normalize(value);
    } else if (arg.startsWith("-")) throw new CLIError(`unknown option '${arg}'`);
    else { if (filePath !== null) throw new CLIError("cannot play multiple files"); filePath = arg; }
  }
  return { loopEnabled, filePath, folderPath };
}

export function checkDependencies(): void {
  for (const name of ["ffplay", "ffprobe"]) {
    const paths = (process.env.PATH ?? "").split(path.delimiter);
    if (!paths.some((dir) => {
      try { accessSync(path.join(dir, name), constants.X_OK); return true; } catch { return false; }
    })) throw new CLIError(`dependency '${name}' not found. Please install FFmpeg.`);
  }
}

export function validateOptions(options: PlayerOptions): void {
  if (options.filePath && options.folderPath) throw new CLIError("cannot play file and folder together");
  if (options.filePath && !statSafe(options.filePath, "file")) throw new CLIError("invalid file");
  if (options.folderPath && !statSafe(options.folderPath, "directory")) throw new CLIError("invalid folder");
}
function statSafe(target: string, kind: "file" | "directory"): boolean {
  try { const stat = statSync(target); return kind === "file" ? stat.isFile() : stat.isDirectory(); } catch { return false; }
}

export function buildPlaylist(options: PlayerOptions): string[] {
  if (options.folderPath) {
    const playlist = readdirSync(options.folderPath).filter((name) => !name.startsWith(".")).map((name) => path.join(options.folderPath!, name)).filter((file) => statSafe(file, "file") && file.toLowerCase().endsWith(".mp3")).sort();
    if (!playlist.length) throw new CLIError(`Only mp3 files are supported\n'${options.folderPath}' has no mp3 files`);
    return playlist;
  }
  if (!options.filePath) throw new CLIError("provide a file or folder");
  if (!options.filePath.toLowerCase().endsWith(".mp3")) throw new CLIError("only mp3 files are supported");
  return [options.filePath];
}

async function withInstanceLock<T>(run: () => Promise<T>): Promise<T> {
  const lockPath = INSTANCE_LOCK_PATH;
  let handle;
  try {
    const stat = existsSync(lockPath) ? lstatSync(lockPath) : null;
    if (stat?.isSymbolicLink()) throw new CLIError("could not acquire instance lock: refusing symbolic link");
    try {
      handle = await open(lockPath, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600);
      await handle.writeFile(String(process.pid));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const existingPid = Number((await readFile(lockPath, "utf8")).trim());
      if (Number.isSafeInteger(existingPid) && existingPid > 0) {
        try { process.kill(existingPid, 0); throw new CLIError("another SONIC instance is already running"); }
        catch (checkError) {
          if (checkError instanceof CLIError) throw checkError;
          if ((checkError as NodeJS.ErrnoException).code !== "ESRCH") throw checkError;
        }
        await unlink(lockPath);
        return withInstanceLock(run);
      }
      throw new CLIError("another SONIC instance is already running");
    }
    return await run();
  } finally {
    await handle?.close();
    if (handle) {
      const ownerPid = Number((await readFile(lockPath, "utf8").catch(() => "")).trim());
      if (ownerPid === process.pid) await unlink(lockPath).catch(() => undefined);
    }
  }
}

export async function main(argv = process.argv.slice(2)): Promise<number> {
  if (!argv.length) { printHelp(); return 0; }
  let options: PlayerOptions | null;
  try { options = parseArguments(argv); if (!options) return 0; checkDependencies(); }
  catch (error) { console.error(`Error: ${(error as Error).message}\nSee --help for more info`); return 1; }
  try {
    validateOptions(options);
    const playlist = buildPlaylist(options);
    return await withInstanceLock(() => new Player(options!, playlist).run());
  } catch (error) { console.error(`Error: ${(error as Error).message}\nSee --help for more info`); return 1; }
}
