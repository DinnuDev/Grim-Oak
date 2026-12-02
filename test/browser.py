import asyncio, sys
from playwright.async_api import async_playwright
URL="http://localhost:8765/index.html"
async def run(name, vp, mobile):
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        ctx = await b.new_context(viewport=vp, device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile)
        pg = await ctx.new_page(); errs=[]
        pg.on("pageerror", lambda e: errs.append("PAGEERROR "+str(e)))
        pg.on("console", lambda m: errs.append("CONSOLE "+m.text) if m.type=="error" else None)
        await pg.goto(URL); await pg.wait_for_timeout(2500)
        await pg.screenshot(path=f"/tmp/{name}_title.png")
        await pg.click("#tNew"); await pg.wait_for_timeout(800)
        for i in range(4):
            if await pg.is_visible("#dialog"): await pg.click("#dialog"); await pg.wait_for_timeout(250)
        await pg.screenshot(path=f"/tmp/{name}_road.png")
        # scripted: grab lantern and walk into the shed, via the engine API
        await pg.evaluate("""async () => {
          const g = window.__grimoak.game; const sleep = ms => new Promise(r=>setTimeout(r,ms));
          const mv = async d => { while (g.move) await sleep(16); g.tryMove(d); await sleep(170); };
          await mv('right'); g.P.dir='down'; g.act(); await sleep(200);
          for (const d of ['right','right','right','right','right','right','right','down','down','down','down','down','down','down','down']) await mv(d);
          for (const d of ['up','up','up']) await mv(d);
        }""")
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=f"/tmp/{name}_shed.png")
        # jump to chapel to see moonbeam + mirrors
        await pg.evaluate("""() => { const g = window.__grimoak.game; g.enterMap('chapel', 23, 9, 'right', true); g.act(); g.paused=false; }""")
        await pg.wait_for_timeout(900)
        for i in range(3):
            if await pg.is_visible("#dialog"): await pg.click("#dialog"); await pg.wait_for_timeout(200)
        await pg.screenshot(path=f"/tmp/{name}_chapel.png")
        await pg.evaluate("""() => { const g = window.__grimoak.game; g.enterMap('inn', 10, 2, 'up', true); g.addInv('matches'); g.act(); }""")
        await pg.wait_for_timeout(900)
        for i in range(4):
            if await pg.is_visible("#dialog"): await pg.click("#dialog"); await pg.wait_for_timeout(200)
        await pg.evaluate("() => { const g = window.__grimoak.game; g.P.x=9; g.P.y=1; g.P.dir='up'; g.act(); }")
        await pg.wait_for_timeout(1800)
        for i in range(4):
            if await pg.is_visible("#dialog"): await pg.click("#dialog"); await pg.wait_for_timeout(200)
        await pg.screenshot(path=f"/tmp/{name}_inn.png")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f"/tmp/{name}_pause.png")
        await b.close()
        print(name, "errors:", errs[:10])
async def main():
    await run("desk", {"width":1280,"height":720}, False)
    await run("phone", {"width":390,"height":844}, True)
asyncio.run(main())
