#!/bin/sh
# Run from the site root with Sculta, g++ and ImageMagick installed.
set -eu
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
sculta eval --strict --scene --out "$dir/scene.obj" < scripts/orbit/scene.sculta
g++ -std=c++20 -O3 -fopenmp scripts/orbit/render.cpp -o "$dir/render"
"$dir/render" < "$dir/scene.obj" > "$dir/orbit.ppm"
magick "$dir/orbit.ppm" -quality 92 public/images/site/orbit.webp
magick "$dir/orbit.ppm" -gravity center -crop 760x760+0+0 +repage -resize 88x88 public/images/site/orbit-icon.webp
