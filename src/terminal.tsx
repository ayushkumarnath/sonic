import React, { useEffect, useState } from "react";
import { Box, Text, useWindowSize } from "ink";
import type { PlaybackSnapshot } from "./models.js";
import { LOOP_ICON, MAX_SONG_TITLE_LEN, PAUSE_ICON, PLAY_ICON, PROGRESS_BAR_LEN, PROGRESS_EMPTY_BLOCK_ICON, PROGRESS_FILLED_BLOCK_ICON } from "./settings.js";
import { formatMsToClock } from "./timing.js";

export function truncateTitle(title: string, limit = MAX_SONG_TITLE_LEN): string {
  if (displayWidth(title) <= limit) return title;
  return `${takeDisplayWidth(title, limit - 3)}...`;
}

function displayWidth(text: string): number {
  let width = 0;
  for (const character of text) {
    if (/\p{Mark}|\p{Format}/u.test(character)) continue;
    width += /[\u1100-\u115f\u2329\u232a\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u.test(character) ? 2 : 1;
  }
  return width;
}

function takeDisplayWidth(text: string, maximum: number): string {
  let result = "";
  let width = 0;
  for (const character of text) {
    const nextWidth = displayWidth(character);
    if (width + nextWidth > maximum) break;
    result += character;
    width += nextWidth;
  }
  return result;
}

export function titleFrame(title: string, offset: number): string {
  if (displayWidth(title) <= MAX_SONG_TITLE_LEN) return title;
  const characters = Array.from(`  ${title}  `);
  const start = offset % characters.length;
  const rotated = characters.slice(start).concat(characters.slice(0, start)).join("");
  return `${takeDisplayWidth(rotated, MAX_SONG_TITLE_LEN - 3)}...`;
}

export function progressBlocks(positionMs: number, durationMs: number): string {
  const ratio = durationMs > 0 ? positionMs / durationMs : 0;
  const filled = Math.min(PROGRESS_BAR_LEN, Math.max(0, Math.floor(ratio * PROGRESS_BAR_LEN)));
  return PROGRESS_FILLED_BLOCK_ICON.repeat(filled) + PROGRESS_EMPTY_BLOCK_ICON.repeat(PROGRESS_BAR_LEN - filled);
}

export function screenSizeWarning(rows: number, columns: number, minimumWidth: number): string | null {
  if (rows <= 17) return "Screen height is too small";
  if (columns <= minimumWidth) return "Screen width is too small";
  return null;
}

function createSpectrumRows(): string[] {
  const heights = Array.from({ length: 30 }, () => Math.floor(Math.random() * 10) + 1);
  return Array.from({ length: 10 }, (_, row) => heights
    .map((height) => height >= 10 - row ? "." : " ")
    .join(""));
}

export function TerminalUI({ snapshot }: { snapshot: PlaybackSnapshot }): React.JSX.Element {
  const [spectrumRows, setSpectrumRows] = useState(createSpectrumRows);
  const [titleOffset, setTitleOffset] = useState(0);
  const [titleSource, setTitleSource] = useState("");
  const { columns, rows } = useWindowSize();
  useEffect(() => {
    if (!snapshot.paused && (snapshot.firstRender || [3, 6, 9].includes(snapshot.renderTick))) {
      setSpectrumRows(createSpectrumRows());
    }
  }, [snapshot.firstRender, snapshot.paused, snapshot.renderTick]);
  useEffect(() => {
    if (snapshot.songTitle !== titleSource) {
      setTitleSource(snapshot.songTitle);
      setTitleOffset(0);
    } else if (snapshot.firstRender) {
      setTitleOffset(0);
    } else if ([5, 10].includes(snapshot.renderTick)) {
      setTitleOffset((offset) => offset + 1);
    }
  }, [snapshot.firstRender, snapshot.renderTick, snapshot.songTitle, titleSource]);
  const progress = progressBlocks(snapshot.playbackPositionMs, snapshot.mediaDurationMs);
  const title = titleFrame(snapshot.songTitle, titleOffset);
  const controlBar = `${snapshot.paused ? PLAY_ICON : PAUSE_ICON}${snapshot.loopEnabled ? ` ${LOOP_ICON} ` : " "} [${progress}] ${formatMsToClock(snapshot.playbackPositionMs)} / ${formatMsToClock(snapshot.mediaDurationMs)}`;
  const minimumWidth = Math.max(30, "[Now playing]: ".length + MAX_SONG_TITLE_LEN, controlBar.length);
  const warning = screenSizeWarning(rows, columns, minimumWidth);
  if (warning) {
    const text = columns > 0 && warning.length > columns
      ? `${warning.slice(0, Math.max(0, columns - 3))}...`.slice(0, columns)
      : warning;
    return <Box width={columns} height={rows} alignItems="center" justifyContent="center">
      <Text>{text}</Text>
    </Box>;
  }

  return <Box width={columns} height={rows} flexDirection="column" alignItems="center" justifyContent="center">
    {!snapshot.paused && <Box flexDirection="column" alignItems="center">
      {spectrumRows.map((line, index) => <Text key={index} color="white">{line}</Text>)}
      <Text color="white">{"-".repeat(30)}</Text>
    </Box>}
    <Box marginTop={1}>
      <Text>[Now playing]: {title}</Text>
    </Box>
    <Box marginTop={1}>
      <Text>{controlBar}</Text>
    </Box>
    <Box marginTop={1}>
      <Text dimColor>k/Space pause · j/← back · l/→ forward · n next · p previous · q quit</Text>
    </Box>
  </Box>;
}
