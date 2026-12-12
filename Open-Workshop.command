#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="$HOME/.local/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ ! -f dist/index.html ]] || [[ -n "$(find src public -type f -newer dist/index.html -print -quit)" ]]; then
  npm run build
fi
exec node --import tsx --input-type=module <<'JS'
import {app} from "./server/index.ts";
import {storage} from "./server/storage.ts";
import {execFile} from "node:child_process";
const host = "127.0.0.1";
function launch(port) {
  const server = app.listen(port, host, () => {
    const url = "http://" + host + ":" + server.address().port + "/vr";
    console.log("Workshop open at " + url + "\nKeep this window open. Press Control-C to stop.");
    execFile("/usr/bin/open", [url], error => {
      if (error) console.log("Open " + url + " in your browser.");
    });
    storage.init().catch(error => console.warn("Storage unavailable", error.message));
  });
  server.on("error", error => {
    if (error.code === "EADDRINUSE" && port) return launch(0);
    console.error("Unable to start workshop", error.message);
    process.exit(1);
  });
}
launch(5173);
JS
