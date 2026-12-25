#!/usr/bin/env bash
# Puts a built site in a folder of the repository of the previews, or removes the folder if no site is given:
#   scripts/preview.sh <repository> pr-12 [dist]
set -euo pipefail

repo=$1
folder=$2
dist=${3:-}

temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT

mkdir "$temp/site"
message="Remove $folder"
if [ -n "$dist" ]; then
  message="Update $folder"
  cp -r "$dist" "$temp/site/$folder"
  # All previews share the music, as Pages has no room for a copy in each
  if [ -d "$temp/site/$folder/music" ]; then mv "$temp/site/$folder/music" "$temp/site/music"; fi
  # Without this file Pages leaves out folders that start with _, such as _astro
  touch "$temp/site/.nojekyll"
  printf 'User-agent: *\nDisallow: /\n' > "$temp/site/robots.txt"
fi

# A push is refused if another pull request was faster, so start again from what is there now
for attempt in 1 2 3 4 5; do
  rm -rf "$temp/git"
  # Gets only the names of the files, not the other previews and the music
  git clone --quiet --bare --depth=1 --filter=blob:none "$repo" "$temp/git"
  git="git --git-dir=$temp/git --work-tree=$temp/site -c core.bare=false -c core.autocrlf=false"

  parent=''
  if $git rev-parse --quiet --verify refs/heads/main > /dev/null; then
    parent='-p refs/heads/main'
    $git read-tree refs/heads/main
  elif [ -z "$dist" ]; then
    exit 0
  fi
  $git ls-files -z -- "$folder/" | $git update-index -z --force-remove --stdin
  if [ -n "$dist" ]; then $git -C "$temp/site" add --force --ignore-removal .; fi

  # The other files are not here, and do not need to be
  tree=$($git write-tree --missing-ok)
  if [ -n "$parent" ] && [ "$tree" = "$($git rev-parse 'refs/heads/main^{tree}')" ]; then
    echo 'Nothing has changed'
    exit 0
  fi
  commit=$($git -c user.name='github-actions[bot]' -c user.email='github-actions[bot]@users.noreply.github.com' \
    commit-tree "$tree" $parent -m "$message")
  if $git push --quiet "$repo" "$commit:refs/heads/main"; then exit 0; fi

  echo "The push was refused (attempt $attempt)"
  sleep $((attempt * 5))
done
exit 1
