#!/bin/sh
# Build the app and publish dist/ to the gh-pages branch (GitHub Pages serves it).
set -e
cd "$(dirname "$0")/.."
npm run build
cd dist
touch .nojekyll
rm -rf .git
git init -q -b gh-pages
git add -A
git commit -q -m "Deploy $(date -u +%Y-%m-%dT%H:%MZ)"
git push -q -f "$(cd .. && git remote get-url origin)" gh-pages
rm -rf .git
echo "Deployed."
