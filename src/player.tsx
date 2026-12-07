import React, { useEffect, useRef, useState } from "react";
import { render, useApp, useInput } from "ink";
import path from "node:path";
import { MediaBackend } from "./media.js";
import type { PlaybackSnapshot, PlayerOptions } from "./models.js";
import { TerminalUI } from "./terminal.js";
import { PlaybackClock, formatMsToSeconds } from "./timing.js";
import { NEXT_SONG_KEY, PAUSE_KEY, PREVIOUS_SONG_KEY, QUIT_KEY, SKIP_BACKWARD_KEY, SKIP_FORWARD_KEY, SKIP_LENGTH_MS, SPACE_KEY } from "./settings.js";

export class Player {
  songIndex = 0;
  song = "";
  songTitle = "";
  mediaDurationMs = 0;
  paused = false;
  renderTick = 0;
  firstRender = true;
  zeroDurationTracks = 0;
  errorMessage: string | null = null;
  private shouldQuit = false;
  private restartingMedia = false;
  private trackTimer: ReturnType<typeof setInterval> | null = null;
  clock = new PlaybackClock();
  media = new MediaBackend();

  constructor(public options: PlayerOptions, public playlist: string[]) {}

  async run(): Promise<number> {
    const ui = render(<PlayerScreen player={this} />, { alternateScreen: true, exitOnCtrlC: false });
    const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM", "SIGHUP", "SIGQUIT"];
    const stopOnSignal = (): void => {
      this.shouldQuit = true;
      void this.media.stop().finally(() => ui.unmount());
    };
    for (const signal of signals) process.on(signal, stopOnSignal);
    try {
      await ui.waitUntilExit();
      await this.media.stop();
    } finally {
      for (const signal of signals) process.off(signal, stopOnSignal);
    }
    if (this.errorMessage) console.error(this.errorMessage);
    return 0;
  }

  async playPlaylist(onUpdate: () => void, onQuit: () => void): Promise<void> {
    while (!this.shouldQuit && this.songIndex >= 0 && this.songIndex < this.playlist.length) {
      this.song = this.playlist[this.songIndex]!;
      this.songTitle = path.basename(this.song);
      this.mediaDurationMs = await MediaBackend.probeDurationMs(this.song);
      if (!this.mediaDurationMs) {
        if (++this.zeroDurationTracks >= this.playlist.length) { this.errorMessage = "No tracks with a readable duration were found."; onQuit(); return; }
        this.selectNextSong(); continue;
      }
      this.zeroDurationTracks = 0;
      this.paused = false; this.clock.reset(); this.renderTick = 0; this.firstRender = true;
      this.media.start(this.song); this.clock.startSegment(); onUpdate();
      await new Promise<void>((resolve) => {
        const timer = setInterval(() => {
          this.renderTick = (this.renderTick % 10) + 1;
          if (this.firstRender) this.firstRender = false;
          onUpdate();
          if (!this.restartingMedia && !this.media.isRunning()) {
            clearInterval(timer);
            this.trackTimer = null;
            resolve();
          }
        }, 100);
        this.trackTimer = timer;
        this.finishTrack = resolve;
      });
      await this.media.finish();
      if (this.media.startupError) {
        this.errorMessage = `Could not start ffplay: ${this.media.startupError.message}`;
        break;
      }
      if (!this.navigationChanged && this.songIndex >= 0 && this.songIndex < this.playlist.length) this.selectNextSong();
      this.navigationChanged = false;
    }
    onQuit();
  }
  private finishTrack: (() => void) | null = null;
  private navigationChanged = false;
  private endTrack(): void {
    if (this.trackTimer) clearInterval(this.trackTimer);
    this.trackTimer = null;
    this.finishTrack?.();
    this.finishTrack = null;
  }
  snapshot(): PlaybackSnapshot { return { songTitle: this.songTitle, playbackPositionMs: this.clock.positionMs(), mediaDurationMs: this.mediaDurationMs, paused: this.paused, loopEnabled: this.options.loopEnabled, renderTick: this.renderTick, firstRender: this.firstRender }; }
  selectNextSong(): void { this.songIndex = this.options.loopEnabled ? (this.songIndex + 1) % this.playlist.length : this.songIndex + 1; }
  selectPreviousSong(): void { this.songIndex = this.options.loopEnabled ? (this.songIndex - 1 + this.playlist.length) % this.playlist.length : this.songIndex - 1; }
  async handleInput(input: string, key: { leftArrow?: boolean; rightArrow?: boolean; ctrl?: boolean }, quit: () => void): Promise<void> {
    if (key.ctrl && input === "c") { this.shouldQuit = true; this.endTrack(); quit(); return; }
    if (input === QUIT_KEY) { this.shouldQuit = true; this.endTrack(); quit(); return; }
    if (input === NEXT_SONG_KEY) { this.selectNextSong(); this.navigationChanged = true; this.endTrack(); return; }
    if (input === PREVIOUS_SONG_KEY) { this.selectPreviousSong(); this.navigationChanged = true; this.endTrack(); return; }
    if (input === PAUSE_KEY || input === SPACE_KEY) {
      if (!this.paused) { this.clock.commit(); this.media.pause(); this.paused = true; }
      else {
        this.restartingMedia = true;
        try {
          await this.media.stop();
          this.media.start(this.song, formatMsToSeconds(this.clock.totalDurationMs));
          this.paused = false;
          this.clock.startSegment();
        } finally { this.restartingMedia = false; }
      }
    }
    if (input === SKIP_FORWARD_KEY || key.rightArrow) await this.seek(SKIP_LENGTH_MS);
    if (input === SKIP_BACKWARD_KEY || key.leftArrow) await this.seek(-SKIP_LENGTH_MS);
  }
  private async seek(offsetMs: number): Promise<void> {
    if (!this.paused) this.clock.commit();
    if (offsetMs > 0) this.clock.seekForward(offsetMs); else this.clock.seekBackward(-offsetMs);
    if (!this.paused) {
      this.restartingMedia = true;
      try {
        await this.media.stop();
        this.media.start(this.song, formatMsToSeconds(this.clock.totalDurationMs));
        this.clock.startSegment();
      } finally { this.restartingMedia = false; }
    }
  }
}

function PlayerScreen({ player }: { player: Player }): React.JSX.Element {
  const { exit } = useApp();
  const [snapshot, setSnapshot] = useState(player.snapshot());
  const [done, setDone] = useState(false);
  const inputQueue = useRef<Promise<void>>(Promise.resolve());
  useInput((input, key) => {
    inputQueue.current = inputQueue.current.then(async () => {
      await player.handleInput(input, key, () => setDone(true));
      setSnapshot(player.snapshot());
    }).catch((error: unknown) => {
      player.errorMessage = `Playback failed: ${error instanceof Error ? error.message : String(error)}`;
      setDone(true);
    });
  });
  useEffect(() => { void player.playPlaylist(() => setSnapshot(player.snapshot()), () => setDone(true)); }, [player]);
  useEffect(() => { if (done) exit(); }, [done, exit]);
  return <TerminalUI snapshot={snapshot} />;
}
