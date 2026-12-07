export interface PlayerOptions {
  loopEnabled: boolean;
  filePath: string | null;
  folderPath: string | null;
}

export interface PlaybackSnapshot {
  songTitle: string;
  playbackPositionMs: number;
  mediaDurationMs: number;
  paused: boolean;
  loopEnabled: boolean;
  renderTick: number;
  firstRender: boolean;
}
