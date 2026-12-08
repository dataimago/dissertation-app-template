#!/usr/bin/env bash
# Level-3 author SessionStart orientation. Read-only, bounded: never reads
# secrets, raw/private/, or anything outside this repo.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT" || exit 0
name="$(grep -m1 -E '^[[:space:]]*name:' dataimago-spec.yaml 2>/dev/null | tr -d '\r' | sed -E 's/^[[:space:]]*name:[[:space:]]*//; s/["'"'"']//g')"
echo "=== ${name:-this dissertation} — author orientation ==="
echo
if [ -f wiki/index.md ]; then
  echo "## Knowledge base"; grep -m1 -i "status:" wiki/index.md 2>/dev/null || echo "wiki/index.md present"
else
  echo "## Knowledge base: not yet seeded — run /ingest (reads raw/, writes wiki/)"
fi
if [ -f raw/MANIFEST.md ]; then
  echo "## raw/ manifest: $(grep -m1 -iE '^(Last ingest|Status):' raw/MANIFEST.md 2>/dev/null || echo present)"
fi
if [ -d raw/inbox ] && [ -n "$(ls -A raw/inbox 2>/dev/null | grep -v -E '^(\.dataimago-keep|\.gitkeep)$')" ]; then
  echo "## raw/inbox/ has unsorted material — /ingest will classify it"
fi
# The thesis book's home is asked of tools/book-home.mjs, the one place that
# reads it from dataimago-spec.yaml (the landing page and the skills ask it
# too). This hook reads no spec field for it and joins no path: it prints the
# folder the command names, or the one line the command gives when it names
# none. If the command cannot run (no Node.js), it says so and names no folder.
book=""; book_home=""; book_note=""
book_out="$(node tools/book-home.mjs 2>/dev/null)"
book_status=$?
if [ "$book_status" = 0 ]; then
  book="$(printf '%s\n' "$book_out" | sed -n 's/^book folder: //p' | head -n 1)"
  book_home="$(printf '%s\n' "$book_out" | sed -n 's/^home: //p' | head -n 1)"
fi
if [ -n "$book" ]; then
  [ "$book_home" = referenced ] && book_note="the referenced repository holds the manuscript; its working chapters, once imported, are in "
  echo "## Book: ${book_note}${book}/"
elif [ "$book_status" = 1 ] && [ "${book_out#no book folder: }" != "$book_out" ]; then
  echo "## Book: ${book_out#no book folder: }"
else
  echo "## Book: $(cat src/copy/book-home-not-run.txt 2>/dev/null)"
fi
if [ -f raw/manuscript/LOCKED.md ]; then
  echo "## Manuscript: LOCKED as v1.0 (raw/manuscript/) — extend, never regenerate"
  echo "   $(cat src/copy/locked-chapters.txt 2>/dev/null)"
  echo "   $(cat src/copy/locked-build-fix.txt 2>/dev/null)"
  # "Not yet created" only when the book has no chapters/: a false one would send
  # /import-manuscript over a working copy. Nothing is said when no folder is named.
  if [ -n "$book" ]; then
    if [ -d "$book/chapters" ]; then
      echo "   derivative chapters: $book/chapters"
    else
      echo "   derivative chapters: not yet created in $book/chapters/ (run /import-manuscript)"
    fi
  fi
fi
if [ -f wiki/log.md ]; then echo; echo "## Recent"; grep -m4 '^## ' wiki/log.md; fi
echo
echo "Read ./AGENTS.md and ./KNOWLEDGE.md. Your work stays yours — nothing leaves this repo without your action."
