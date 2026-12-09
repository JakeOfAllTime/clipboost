#!/usr/bin/env bash
# Regenerates the synthetic test videos in tests/fixtures/.
# Each clip is a row of solid-colour "scenes" of known length. Every frame
# shows its scene number, timestamp and frame number, so a test (or a person)
# can read exactly which source frame ended up in an export.
# Requires ffmpeg with libx264 and drawtext (fontconfig).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=tests/fixtures
mkdir -p "$OUT"
FONT=$(fc-match -f '%{file}' 'sans:bold')

# make_scenes <output> <width> <height> <seconds per scene> <colour>...
make_scenes() {
  local out=$1 w=$2 h=$3 len=$4; shift 4
  local n=$# inputs=() labels=""
  local i=0
  for c in "$@"; do
    inputs+=(-f lavfi -i "color=c=$c:s=${w}x${h}:d=$len:r=30,format=yuv420p")
    labels+="[$i]"; i=$((i + 1))
  done
  local total=$((n * len)) fs=$((h / 20))
  ffmpeg -loglevel error -y "${inputs[@]}" \
    -f lavfi -i "sine=f=220:beep_factor=4:d=$total" \
    -filter_complex "${labels}concat=n=$n:v=1:a=0,
drawtext=fontfile=$FONT:fontsize=$fs:fontcolor=white:x=(w-tw)/2:y=h/2-2*$fs:text='scene %{eif\:floor(t/$len)+1\:d}/$n',
drawtext=fontfile=$FONT:fontsize=$((fs * 3 / 2)):fontcolor=white:x=(w-tw)/2:y=h/2-$fs/2:text='%{pts\:hms}',
drawtext=fontfile=$FONT:fontsize=$fs:fontcolor=white:x=(w-tw)/2:y=h/2+2*$fs:text='frame %{n}'[v]" \
    -map '[v]' -map "$n:a" -c:v libx264 -preset veryfast -crf 30 -g 30 \
    -c:a aac -b:a 64k -shortest -movflags +faststart "$OUT/$out"
  echo "wrote $OUT/$out ($(du -h "$OUT/$out" | cut -f1))"
}

# 30 s vertical phone clip: five 6 s scenes.
make_scenes scenes-30s-vertical.mp4 360 640 6 0x1e3a8a 0x065f46 0x7c2d12 0x581c87 0x9d174d
