#!/usr/bin/env bash
# 開発用: SolidCraft（tangency-labs/solidcraft, MIT OR Apache-2.0）の公式リリースの web 版を取得して展開する。
# 改変せずにそのまま使う。コードはこのリポジトリにコミットしない（.solidcraft-web/ は .gitignore 済み）。
# 使い方: scripts/fetch-solidcraft.sh [version(例: 0.53.0) | latest] [展開先]
#   既定: latest, ./.solidcraft-web
# 必要なもの: gh（GitHub CLI）, unzip, shasum または sha256sum
set -euo pipefail

REPO="tangency-labs/solidcraft"
version="${1:-latest}"
dest="${2:-.solidcraft-web}"

if [ "$version" = "latest" ]; then
  tag="$(gh release view -R "$REPO" --json tagName --jq .tagName)"
else
  tag="v${version#v}"
fi
ver="${tag#v}"
zip="solidcraft-web-${ver}.zip"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

echo "取得: $REPO $tag ($zip)"
gh release download "$tag" -R "$REPO" -p "$zip" -p SHA256SUMS.txt -D "$tmp"

expected="$(awk -v f="$zip" '$2 == f || $2 == "*"f { print $1 }' "$tmp/SHA256SUMS.txt")"
if [ -z "$expected" ]; then
  echo "SHA256SUMS.txt に $zip がありません" >&2
  exit 1
fi
if command -v sha256sum >/dev/null 2>&1; then
  actual="$(sha256sum "$tmp/$zip" | awk '{print $1}')"
else
  actual="$(shasum -a 256 "$tmp/$zip" | awk '{print $1}')"
fi
if [ "$expected" != "$actual" ]; then
  echo "SHA-256 が一致しません: expected=$expected actual=$actual" >&2
  exit 1
fi

mkdir -p "$tmp/extract"
unzip -q "$tmp/$zip" -d "$tmp/extract"
# zip の中身が 1 つのディレクトリにまとまっていれば、その中を使う
root="$tmp/extract"
if [ ! -f "$root/index.html" ]; then
  inner="$(find "$root" -mindepth 2 -maxdepth 3 -name index.html -print -quit)"
  if [ -z "$inner" ]; then
    echo "zip に index.html がありません" >&2
    exit 1
  fi
  root="$(dirname "$inner")"
fi

rm -rf "$dest"
mkdir -p "$dest"
cp -R "$root"/. "$dest"/
echo "$tag" > "$dest/SOLIDCRAFT_VERSION"
echo "展開しました: $dest ($tag)"
