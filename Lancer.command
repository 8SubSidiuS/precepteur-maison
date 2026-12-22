#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
command -v npm >/dev/null || { echo "Installez Node.js 24 LTS depuis nodejs.org."; exit 1; }
exec npm start -- --navigateur
