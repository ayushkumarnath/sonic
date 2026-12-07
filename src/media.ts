import { spawn, type ChildProcess } from "node:child_process";

export function buildFfplayArgs(song: string, positionSeconds?: string): string[] {
  const args = ["-nodisp", "-autoexit", "-nostats", "-hide_banner"];
  if (positionSeconds !== undefined) args.push("-ss", positionSeconds);
  args.push(song);
  return args;
}

export function parseDurationMs(stdout: string, failed = false): number {
  if (failed || !stdout.trim()) return 0;
  const seconds = Number(stdout.trim());
  return Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds * 1000) : 0;
}

export class MediaBackend {
  static readonly STOP_TIMEOUT_MS = 1000;
  process: ChildProcess | null = null;
  startupError: Error | null = null;

  static async probeDurationMs(song: string): Promise<number> {
    const { execFile } = await import("node:child_process");
    return new Promise((resolve) => execFile("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", song], (error, stdout) => {
      resolve(parseDurationMs(stdout, error !== null));
    }));
  }

  start(song: string, positionSeconds?: string): void {
    this.startupError = null;
    this.process = spawn("ffplay", buildFfplayArgs(song, positionSeconds), { stdio: "ignore" });
    this.process.once("error", (error) => { this.startupError = error; });
  }
  isRunning(): boolean { return this.process !== null && this.startupError === null && this.process.exitCode === null && this.process.signalCode === null; }
  pause(): void {
    if (!this.isRunning() || !this.process?.pid) return;
    try { process.kill(this.process.pid, "SIGSTOP"); } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
  }
  async stop(): Promise<void> {
    const child = this.process;
    this.process = null;
    if (!child || !child.pid || child.exitCode !== null || child.signalCode !== null) return;
    if (child.pid) {
      try { process.kill(child.pid, "SIGCONT"); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
    }
    try { child.kill("SIGTERM"); } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(() => {
        child.kill("SIGKILL");
        resolve();
      }, MediaBackend.STOP_TIMEOUT_MS);
      child.once("exit", () => {
        clearTimeout(timeout);
        resolve();
      });
    });
  }
  async finish(): Promise<void> { await this.stop(); }
}
