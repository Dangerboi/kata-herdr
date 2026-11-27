#!/bin/bash
set -euo pipefail
source_tree=$1
capture_dir=${KATA_LINK_CAPTURE_DIR:-$FIXTURE_ROOT}
mkdir -p "$capture_dir"
mods="$HERDR_APP_HOME/mods"
mkdir -p "$mods/proof/lib"
printf '{"frame.welcomed":"skipped"}\n' > "$HERDR_APP_HOME/shared.json"
printf '{"last_run":"0.1.18","presented":[]}\n' > "$HERDR_APP_HOME/update-notes.json"
if [[ -d "$mods/kata-herdr" ]]; then mv "$mods/kata-herdr" "$FIXTURE_ROOT/check-wrappers"; fi
cp -R "$source_tree/mods/kata-herdr" "$mods/kata-herdr"
cp "$mods/kata-herdr/link.js" "$mods/proof/link.js"
cp "$mods/kata-herdr/lib/link-routing.js" "$mods/proof/lib/"
printf '{"place":"none"}\n' > "$mods/proof/mod.json"
first=$(kata create 'First linked fixture title' --json | jq -er .issue.short_id)
kata projects create 'encoded project' --json >/dev/null
second=$(kata create 'Second linked fixture title' --project 'encoded project' --json | jq -er .issue.short_id)
cat > "$mods/proof/main.js" <<'JS'
import { View, div } from 'gpui-kit';
import { checking, panes, focused, props, writeTextFile } from 'herdr';
import { handleLink } from './link.js';
export default class Proof extends View {
  init(_, cx) {
    if (checking()) return;
    const p = props();
    let count = 0;
    cx.timer.every(1000, () => {
      const step = ++count;
      if (![2, 8, 13].includes(step)) return;
      const terminal = panes().find(x => x.pane === p.source.pane);
      if (!terminal) return;
      const snap = () => ({focus:focused()?.pane, panes:panes().filter(x => x.tab === p.source.tab).map(x => ({pane:x.pane,mod:x.mod}))});
      if (step === 13) { writeTextFile(p.result + step, JSON.stringify(snap()), null); return; }
      const url = step === 2 ? p.first : p.second;
      const result = handleLink({source:p.source, link:{kind:'url', url}});
      cx.timer.after(500, () => writeTextFile(p.result + step, JSON.stringify({result, ...snap()}), null));
    });
  }
  render() { return div().child('Fixture link invocation'); }
}
JS
"${HERDR_APP_BINARY:-/Applications/Herdr.app/Contents/MacOS/Herdr}" > "$FIXTURE_ROOT/fixture-app.log" 2>&1 &
app=$!
trap 'kill "$app" 2>/dev/null || true; wait "$app" 2>/dev/null || true' EXIT
for ((i=0;i<150;i++)); do
  if herdr-app status >/dev/null 2>&1; then break; fi
  kill -0 "$app" || { cat "$FIXTURE_ROOT/fixture-app.log"; exit 1; }
  sleep .2
done
space=$(herdr-app 'do' space.new "$(jq -nc --arg folder "$FIXTURE_REPO" '{name:"Link fixture",folder:$folder,argv:["/bin/sh"]}')")
source_pane=$(herdr-app status | jq -er .focused_pane)
herdr-app 'do' pane.split "$(jq -nc --argjson s "$space" --arg pane "$source_pane" --arg folder "$FIXTURE_REPO" --arg first "https://kata.invalid/example-project/$first" --arg second "https://kata.invalid/encoded%20project/$second" --arg result "$FIXTURE_ROOT/proof" '{pane:$pane,direction:"down",mod:"proof",props:{source:{space:$s.space,tab:$s.tab,pane:$pane,machine:null,cwd:$folder},first:$first,second:$second,result:$result}}')" >/dev/null
for ((i=0;i<100;i++)); do [[ -s "$FIXTURE_ROOT/proof2" ]] && break; sleep .2; done
sleep 2
herdr-app shot "$capture_dir/first.png"
for ((i=0;i<100;i++)); do [[ -s "$FIXTURE_ROOT/proof13" ]] && break; sleep .2; done
herdr-app shot "$capture_dir/second.png"
jq -e '.result == "handled"' "$FIXTURE_ROOT/proof2" "$FIXTURE_ROOT/proof8" >/dev/null
jq -s -e '.[0].panes as $first | .[2].panes as $last | ([$first[] | select(.mod == "kata-herdr")] | length) == 1 and ([$last[] | select(.mod == "kata-herdr")] | length) == 2 and ([$first[] | select(.mod == "kata-herdr") | .pane] - [$last[].pane] | length) == 0' "$FIXTURE_ROOT/proof2" "$FIXTURE_ROOT/proof8" "$FIXTURE_ROOT/proof13" >/dev/null
jq . "$FIXTURE_ROOT/proof2" "$FIXTURE_ROOT/proof8" "$FIXTURE_ROOT/proof13"
herdr-app status | jq -e '{overlay:.overlays,errors} | select((.errors | length) == 0)'
