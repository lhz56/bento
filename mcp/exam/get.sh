#!/bin/sh
# A fresh copy of each project the exam asks about (about 300 MB), to check the answers against: sh get.sh
cd "$(dirname "$0")" || exit 1
one='d=repos/$(echo "$1" | tr / _ | tr A-Z a-z); [ -d "$d" ] || { mkdir -p "$d"; curl -sL "https://codeload.github.com/$1/tar.gz/HEAD" | tar xz --strip-components 1 -C "$d" --exclude "*.png" --exclude "*.gif" --exclude "*.jpg" --exclude "*.woff2" --exclude "*.mp4" --exclude "*.svg" --exclude "*.webp" --exclude "*.ttf"; }'
xargs -P 5 -n 1 sh -c "$one" _ < repos.txt
