#!/bin/sh
# Graded frames to what the page serves: encode.sh <png dir> <name> <crf>
#
# One frame gives <name>.avif. More than one also gives <name>.mp4, with the
# still taken from the first frame so the film can start where it left off.
# The still stays 8 bit: the sharp inside Next cannot read a 10-bit AVIF.
set -eu
frames=$1 name=$2 crf=$3
colour='-color_primaries bt709 -color_trc iec61966-2-1 -colorspace bt709 -color_range tv'
filter='scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'
ffmpeg -hide_banner -loglevel error -y -i "$frames/0000.png" -vf "$filter" $colour \
  -c:v libaom-av1 -still-picture 1 -crf 14 -b:v 0 -cpu-used 4 -threads 2 "$name.avif"
[ -e "$frames/0001.png" ] || exit 0
ffmpeg -hide_banner -loglevel error -y -framerate 24 -i "$frames/%04d.png" -vf "$filter" $colour \
  -c:v libx264 -preset slow -tune film -crf "$crf" -threads 2 -an -movflags +faststart "$name.mp4"
