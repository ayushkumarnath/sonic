import React from "react";
import { Box, Text, useWindowSize } from "ink";
import type { PlaybackSnapshot } from "./models.js";
import { LOOP_ICON, MAX_SONG_TITLE_LEN, PAUSE_ICON, PLAY_ICON, PROGRESS_BAR_LEN, PROGRESS_EMPTY_BLOCK_ICON, PROGRESS_FILLED_BLOCK_ICON } from "./settings.js";
import { formatMsToClock } from "./timing.js";

export function truncateTitle(title: string, limit = MAX_SONG_TITLE_LEN): string {
  return title.length > limit ? `${title.slice(0, limit - 3)}...` : title;
}

export function TerminalUI({ snapshot }: { snapshot: PlaybackSnapshot }): React.JSX.Element {
  const { columns, rows } = useWindowSize();
  const ratio = snapshot.mediaDurationMs > 0 ? snapshot.playbackPositionMs / snapshot.mediaDurationMs : 0;
  const filled = Math.min(PROGRESS_BAR_LEN, Math.max(0, Math.floor(ratio * PROGRESS_BAR_LEN)));
  const progress = PROGRESS_FILLED_BLOCK_ICON.repeat(filled) + PROGRESS_EMPTY_BLOCK_ICON.repeat(PROGRESS_BAR_LEN - filled);
  const title = truncateTitle(snapshot.songTitle);
  const controlBar = `${snapshot.paused ? PLAY_ICON : PAUSE_ICON}${snapshot.loopEnabled ? ` ${LOOP_ICON} ` : " "} [${progress}] ${formatMsToClock(snapshot.playbackPositionMs)} / ${formatMsToClock(snapshot.mediaDurationMs)}`;
  const minimumWidth = Math.max(30, "[Now playing]: ".length + MAX_SONG_TITLE_LEN, controlBar.length);
  const minimumHeight = 16;
  const warning = rows <= minimumHeight
    ? "Screen height is too small"
    : columns <= minimumWidth
      ? "Screen width is too small"
      : null;
  const spectrumHeights = Array.from({ length: 30 }, () => Math.floor(Math.random() * 10) + 1);
  const spectrumRows = Array.from({ length: 10 }, (_, row) => spectrumHeights
    .map((height) => height >= 10 - row ? "." : " ")
    .join(""));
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
      {spectrumRows.map((line, index) => <Text key={index} color="green">{line}</Text>)}
      <Text color="green">{"-".repeat(30)}</Text>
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
