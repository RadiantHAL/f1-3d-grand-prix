"""Render src/game/GtLivery.ts to blender/liveries/*.png, so game and .glb share one source."""
import base64, subprocess
from playwright.sync_api import sync_playwright

ENTRY = '''import { CAR_CATALOG } from "./src/game/CarCatalog";
import { GT_TEAMS, setRosterClass } from "./src/game/GtRoster";
import { gtLiveryTexture } from "./src/game/GtLivery";
import { hyperLiveryTexture } from "./src/game/HyperLivery";
import { HYPER_TEAMS } from "./src/game/HyperRoster";
const out: string[][] = [];
for (const [cls, teams, draw] of [["gt", GT_TEAMS, gtLiveryTexture], ["endurance", HYPER_TEAMS, hyperLiveryTexture]] as const) {
  setRosterClass(cls);
  for (const c of CAR_CATALOG) out.push([teams[c.id].model, (draw(c).image as HTMLCanvasElement).toDataURL()]);
}
(window as any).out = out;'''
js = subprocess.run(["npx", "esbuild", "--bundle", "--loader=ts", "--log-level=error"],
                    input=ENTRY, capture_output=True, text=True, check=True).stdout
with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page()
    page.add_script_tag(content=js)
    for model, url in page.evaluate("window.out"):
        open(f"blender/liveries/{model}.png", "wb").write(base64.b64decode(url.split(",")[1]))
    b.close()
