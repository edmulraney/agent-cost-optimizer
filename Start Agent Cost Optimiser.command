#!/bin/zsh
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.volta/bin:$HOME/.docker/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"
if ! command -v node >/dev/null && [ -s "$HOME/.nvm/nvm.sh" ]; then
  source "$HOME/.nvm/nvm.sh"
fi
if ! command -v node >/dev/null || ! node -e "process.exit(+process.versions.node.split('.')[0]<20 ? 1 : 0)"; then
  osascript -e 'display dialog "Install Node.js 20 or newer and open this launcher again." buttons {"OK"} default button 1'
  open https://nodejs.org/en/download
  exit 1
fi
echo "Starting Agent Cost Optimiser. Leave this window open while using the app."
if ! node --input-type=module -e "import 'typescript'; import 'quickjs-emscripten'" 2>/dev/null; then
  echo "Setting up dependencies for the first launch…"
  npm ci --ignore-scripts --no-fund --no-audit || { echo "Check your network and reopen the launcher."; exit 1; }
fi
exec node server.mjs
