# SONIC - Terminal Music Player

SONIC is a terminal music player for Linux. It plays MP3 files and playlists with `ffplay`, and provides playback controls, seeking, looping, and a terminal interface built with Ink.

## Requirements

- Linux x86_64
- Node.js 24+ and pnpm
- `ffplay` and `ffprobe` from FFmpeg
- A Nerd Font is recommended for playback icons

## Install

Download and extract a release archive, then run `./install.sh`. The installer builds SONIC with pnpm and installs it to `~/.local/bin/sonic`. It does not edit shell startup files. Run `sonic --version` to verify.

## Run from source

```shell
pnpm install
pnpm start -- --help
```

## Build

```shell
pnpm install
pnpm build
./dist/sonic.js --help
```

The bundled program requires Node.js and FFmpeg at runtime.

## Tests

```shell
pnpm test
pnpm typecheck
```

## Usage

```shell
sonic ~/Music/song.mp3
sonic -f ~/Music --loop
```

Options: `-h, --help`, `-v, --version`, `-l, --loop`, and `-f, --play-folder <folder>`.

Controls: `k` or Space pauses; `j`/Left and `l`/Right seek; `n` and `p` change tracks; `q` quits.

SONIC supports MP3 (`.mp3`) files.
