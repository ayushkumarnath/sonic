import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPlaylist, CLIError, parseArguments, validateOptions } from "../src/cli.js";
import { formatMsToClock, formatMsToSeconds, PlaybackClock } from "../src/timing.js";
import { truncateTitle } from "../src/terminal.js";
import { Player } from "../src/player.js";
import type { PlayerOptions } from "../src/models.js";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

test("parses file and loop options in either order", () => {
  assert.deepEqual(parseArguments(["song.mp3", "--loop"]), { loopEnabled: true, filePath: "song.mp3", folderPath: null });
  assert.deepEqual(parseArguments(["-l", "song.mp3"]), { loopEnabled: true, filePath: "song.mp3", folderPath: null });
});
test("rejects invalid and repeated arguments", () => {
  for (const args of [["--bad"], ["-f"], ["-f", "a", "-f", "b"], ["a", "b"]]) assert.throws(() => parseArguments(args), CLIError);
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
test("clock tracks and formats playback time", () => {
  const clock = new PlaybackClock(); clock.totalDurationMs = 7000; clock.seekBackward(9000);
  assert.equal(clock.totalDurationMs, 0);
  assert.equal(formatMsToSeconds(12345), "12.345");
  assert.equal(formatMsToSeconds(5), "0.005");
  assert.equal(formatMsToClock(3723000), "01:02:03");
  assert.equal(formatMsToClock(59999), "00:00:59");
});
test("title truncation uses character count", () => {
  assert.equal(truncateTitle("abcdefgh", 6), "abc...");
  assert.equal(truncateTitle("abc", 6), "abc");
});
test("looping song navigation wraps around", () => {
  const options: PlayerOptions = { loopEnabled: true, filePath: null, folderPath: null };
  const player = new Player(options, ["one.mp3", "two.mp3"]);
  player.songIndex = 1; player.selectNextSong(); assert.equal(player.songIndex, 0);
  player.selectPreviousSong(); assert.equal(player.songIndex, 1);
});
