import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPlaylist, CLIError, parseArguments, validateOptions } from "../src/cli.js";
import { formatMsToClock, formatMsToSeconds, PlaybackClock } from "../src/timing.js";
import { progressBlocks, screenSizeWarning, titleFrame, truncateTitle } from "../src/terminal.js";
import { Player } from "../src/player.js";
import { buildFfplayArgs, MediaBackend, parseDurationMs } from "../src/media.js";
import { PROGRESS_BAR_LEN, PROGRESS_EMPTY_BLOCK_ICON, PROGRESS_FILLED_BLOCK_ICON } from "../src/settings.js";
import type { PlayerOptions } from "../src/models.js";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import { mock } from "node:test";

test("parses file and loop options in either order", () => {
  assert.deepEqual(parseArguments(["song.mp3", "--loop"]), { loopEnabled: true, filePath: "song.mp3", folderPath: null });
  assert.deepEqual(parseArguments(["-l", "song.mp3"]), { loopEnabled: true, filePath: "song.mp3", folderPath: null });
});
test("rejects invalid and repeated arguments", () => {
  const cases: [string[], RegExp][] = [
    [["--bad"], /unknown option/], [["-f"], /requires a folder/], [["-f", ""], /requires a folder/],
    [["-f", "a", "-f", "b"], /only be specified once/], [["a", "b"], /multiple files/],
  ];
  for (const [args, message] of cases) assert.throws(() => parseArguments(args), message);
});
test("validates file/folder exclusivity and builds sorted mp3 playlist", () => {
  assert.throws(() => validateOptions({ loopEnabled: false, filePath: "a", folderPath: "b" }), /file and folder/);
  const dir = mkdtempSync(path.join(os.tmpdir(), "sonic-"));
  try {
    writeFileSync(path.join(dir, "b.MP3"), ""); writeFileSync(path.join(dir, "a.mp3"), ""); writeFileSync(path.join(dir, ".hidden.mp3"), "");
    mkdirSync(path.join(dir, "folder.mp3"));
    assert.deepEqual(buildPlaylist({ loopEnabled: false, filePath: null, folderPath: dir }), [path.join(dir, "a.mp3"), path.join(dir, "b.MP3")]);
  } finally { rmSync(dir, { recursive: true }); }
});
test("validates missing paths and handles empty or unsupported playlists", () => {
  assert.throws(() => validateOptions({ loopEnabled: false, filePath: "missing.mp3", folderPath: null }), /invalid file/);
  assert.throws(() => validateOptions({ loopEnabled: false, filePath: null, folderPath: "missing-folder" }), /invalid folder/);
  assert.throws(() => buildPlaylist({ loopEnabled: false, filePath: "song.wav", folderPath: null }), /only mp3/);
  assert.throws(() => buildPlaylist({ loopEnabled: false, filePath: null, folderPath: null }), /provide a file or folder/);
  const dir = mkdtempSync(path.join(os.tmpdir(), "sonic-empty-"));
  try { assert.throws(() => buildPlaylist({ loopEnabled: false, filePath: null, folderPath: dir }), /no mp3 files/); }
  finally { rmSync(dir, { recursive: true }); }
});
test("clock tracks and formats playback time", () => {
  const clock = new PlaybackClock(); clock.totalDurationMs = 7000; clock.seekBackward(9000);
  assert.equal(clock.totalDurationMs, 0);
  assert.equal(formatMsToSeconds(12345), "12.345");
  assert.equal(formatMsToSeconds(5), "0.005");
  assert.equal(formatMsToSeconds(-5), "-1.995");
  assert.equal(formatMsToClock(3723000), "01:02:03");
  assert.equal(formatMsToClock(59999), "00:00:59");
  clock.seekForward(5000);
  assert.equal(clock.totalDurationMs, 5000);
});
test("ffplay arguments and ffprobe duration output are handled", () => {
  assert.deepEqual(buildFfplayArgs("song.mp3"), ["-nodisp", "-autoexit", "-nostats", "-hide_banner", "song.mp3"]);
  assert.deepEqual(buildFfplayArgs("song.mp3", "12.345"), ["-nodisp", "-autoexit", "-nostats", "-hide_banner", "-ss", "12.345", "song.mp3"]);
  assert.equal(parseDurationMs("123.456\n"), 123456);
  for (const output of ["", "unknown", "nan", "inf", "-inf", "0", "-1"]) assert.equal(parseDurationMs(output), 0);
  assert.equal(parseDurationMs("123", true), 0);
});
test("media stop resumes and terminates an active ffplay child", async (t) => {
  const backend = new MediaBackend();
  const child = new EventEmitter() as ChildProcess;
  const signals: string[] = [];
  Object.assign(child, {
    pid: 123456789,
    exitCode: null,
    signalCode: null,
    killed: false,
    kill: (signal: NodeJS.Signals) => {
      signals.push(signal);
      if (signal === "SIGTERM") {
        queueMicrotask(() => {
          Object.assign(child, { signalCode: "SIGTERM" });
          child.emit("exit", null, "SIGTERM");
        });
      }
      return true;
    },
  });
  t.mock.method(process, "kill", () => true);
  backend.process = child;
  await backend.stop();
  assert.deepEqual(signals, ["SIGTERM"]);
  assert.equal(backend.process, null);
});
test("title truncation uses character count", () => {
  assert.equal(truncateTitle("abcdefgh", 6), "abc...");
  assert.equal(truncateTitle("abc", 6), "abc");
  assert.equal(truncateTitle("界界界界", 6), "界...");
  assert.notEqual(titleFrame("x".repeat(80), 0), titleFrame("x".repeat(80), 1));
});
test("looping song navigation wraps around", () => {
  const options: PlayerOptions = { loopEnabled: true, filePath: null, folderPath: null };
  const player = new Player(options, ["one.mp3", "two.mp3"]);
  player.songIndex = 1; player.selectNextSong(); assert.equal(player.songIndex, 0);
  player.selectPreviousSong(); assert.equal(player.songIndex, 1);
});
test("non-looping navigation advances and backs out of playlist bounds", () => {
  const player = new Player({ loopEnabled: false, filePath: null, folderPath: null }, ["one.mp3", "two.mp3"]);
  player.selectPreviousSong(); assert.equal(player.songIndex, -1);
  player.songIndex = 1; player.selectNextSong(); assert.equal(player.songIndex, 2);
});
test("Ctrl+C requests player shutdown without leaving playback active", async () => {
  const player = new Player({ loopEnabled: false, filePath: null, folderPath: null }, ["song.mp3"]);
  let quit = false;
  await player.handleInput("c", { ctrl: true }, () => { quit = true; });
  assert.equal(quit, true);
});
test("progress bar clamps positions and screen warnings check height first", () => {
  assert.equal(progressBlocks(0, 100), PROGRESS_EMPTY_BLOCK_ICON.repeat(PROGRESS_BAR_LEN));
  assert.equal(progressBlocks(50, 100), PROGRESS_FILLED_BLOCK_ICON.repeat(PROGRESS_BAR_LEN / 2) + PROGRESS_EMPTY_BLOCK_ICON.repeat(PROGRESS_BAR_LEN / 2));
  assert.equal(progressBlocks(120, 100), PROGRESS_FILLED_BLOCK_ICON.repeat(PROGRESS_BAR_LEN));
  assert.equal(progressBlocks(1, 0), PROGRESS_EMPTY_BLOCK_ICON.repeat(PROGRESS_BAR_LEN));
  assert.equal(screenSizeWarning(17, 20, 60), "Screen height is too small");
  assert.equal(screenSizeWarning(24, 60, 60), "Screen width is too small");
  assert.equal(screenSizeWarning(24, 80, 60), null);
});

test("seek and pause controls can be used in succession in either order", async () => {
  const player = new Player({ loopEnabled: false, filePath: null, folderPath: null }, ["song.mp3"]);
  player.song = "song.mp3";
  player.clock.totalDurationMs = 20_000;
  const calls: unknown[][] = [];
  player.media = {
    stop: async () => { calls.push(["stop"]); },
    start: (...args: unknown[]) => { calls.push(["start", ...args]); },
    pause: () => { calls.push(["pause"]); },
  } as unknown as Player["media"];

  await player.handleInput("j", {}, () => {});
  await player.handleInput("k", {}, () => {});
  assert.equal(player.paused, true);
  assert.deepEqual(calls.slice(0, 3), [["stop"], ["start", "song.mp3", "10.000"], ["pause"]]);

  player.paused = false;
  player.clock.totalDurationMs = 20_000;
  calls.length = 0;
  await player.handleInput("k", {}, () => {});
  await player.handleInput("j", {}, () => {});
  await player.handleInput("k", {}, () => {});
  assert.equal(player.paused, false);
  assert.equal(player.clock.totalDurationMs, 10_000);
  assert.deepEqual(calls.at(-2), ["stop"]);
  assert.deepEqual(calls.at(-1), ["start", "song.mp3", "10.000"]);
});

test("playlist playback skips unreadable tracks and reports when all are unreadable", async (t) => {
  const goodPlayer = new Player({ loopEnabled: false, filePath: null, folderPath: null }, ["bad.mp3", "good.mp3"]);
  const started: string[] = [];
  goodPlayer.media = {
    start: (song: string) => { started.push(song); },
    isRunning: () => false,
    finish: async () => {},
    stop: async () => {},
  } as unknown as MediaBackend;
  let probeCount = 0;
  t.mock.method(MediaBackend, "probeDurationMs", async () => ++probeCount === 1 ? 0 : 1000);
  let finished = 0;
  await goodPlayer.playPlaylist(() => {}, () => { finished++; });
  assert.deepEqual(started, ["good.mp3"]);
  assert.equal(finished, 1);

  const badPlayer = new Player({ loopEnabled: false, filePath: null, folderPath: null }, ["bad1.mp3", "bad2.mp3"]);
  badPlayer.media = goodPlayer.media;
  t.mock.method(MediaBackend, "probeDurationMs", async () => 0);
  await badPlayer.playPlaylist(() => {}, () => { finished++; });
  assert.equal(badPlayer.errorMessage, "No tracks with a readable duration were found.");
  assert.equal(finished, 2);
});
