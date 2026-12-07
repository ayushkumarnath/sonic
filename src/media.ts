import { spawn, type ChildProcess } from "node:child_process";

export class MediaBackend {
  static readonly STOP_TIMEOUT_MS = 1000;
  process: ChildProcess | null = null;

  static async probeDurationMs(song: string): Promise<number> {
    const { execFile } = await import("node:child_process");
    return new Promise((resolve) => execFile("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", song], (_error, stdout) => {
      const seconds = Number(stdout.trim());
      resolve(Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds * 1000) : 0);
    }));
  }

  start(song: string, positionSeconds?: string): void {
    const args = ["-nodisp", "-autoexit", "-nostats", "-hide_banner"];
    if (positionSeconds !== undefined) args.push("-ss", positionSeconds);
    args.push(song);
    this.process = spawn("ffplay", args, { stdio: "ignore" });
  }
  isRunning(): boolean { return this.process !== null && this.process.exitCode === null && this.process.signalCode === null; }
  pause(): void {
    if (!this.isRunning() || !this.process?.pid) return;
    try { process.kill(this.process.pid, "SIGSTOP"); } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    }
  }
  async stop(): Promise<void> {
    const child = this.process;
    this.process = null;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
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
