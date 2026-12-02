import asyncio
from playwright.async_api import async_playwright
URL="http://localhost:8765/index.html"
async def dismiss(pg):
    for i in range(10):
        if await pg.is_visible("#dialog"): await pg.click("#dialog"); await pg.wait_for_timeout(120)
        else: break
async def run(name, vp, mobile):
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport=vp, device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile)
        pg = await ctx.new_page(); errs=[]
        pg.on("pageerror", lambda e: errs.append("PAGEERROR "+str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(2000)
        await pg.click("#tNew"); await pg.wait_for_timeout(600); await dismiss(pg)
        pos = "() => { const g = window.__grimoak.game; return [g.P.x, g.P.y, g.P.dir]; }"
        if not mobile:
            print(name, "start", await pg.evaluate(pos))
            await pg.keyboard.press("ArrowRight"); await pg.wait_for_timeout(400); print(" tap right (turn)", await pg.evaluate(pos))
            await pg.keyboard.press("ArrowRight"); await pg.wait_for_timeout(400); print(" tap right (1 step)", await pg.evaluate(pos))
            await pg.keyboard.press("ArrowRight"); await pg.wait_for_timeout(400); print(" tap right (1 step)", await pg.evaluate(pos))
            await pg.keyboard.down("ArrowLeft"); await pg.wait_for_timeout(1300); await pg.keyboard.up("ArrowLeft"); await pg.wait_for_timeout(400)
            print(" hold left 1.3s", await pg.evaluate(pos))
        else:
            btn = pg.locator('#dpad .r')
            await btn.tap(); await pg.wait_for_timeout(400); print(name, " tap right (turn)", await pg.evaluate(pos))
            await btn.tap(); await pg.wait_for_timeout(400); print(" tap right (1 step)", await pg.evaluate(pos))
        await pg.screenshot(path=f"/tmp/{name}_rec_dark.png")
        await pg.evaluate("() => { const g = window.__grimoak.game; g.M.ents.find(e=>e.t==='switch').on = true; g.updateTriggers(0); g.P.x=12; g.P.y=9; }")
        await pg.wait_for_timeout(900); await pg.screenshot(path=f"/tmp/{name}_rec_lit.png")
        await pg.evaluate("() => { const g = window.__grimoak.game; g.enterMap('ward', 13, 2, 'up', true); g.act(); }")
        await pg.wait_for_timeout(900); await dismiss(pg); await pg.screenshot(path=f"/tmp/{name}_ward.png")
        await pg.evaluate("() => { const g = window.__grimoak.game; g.save.flags.act=2; g.P.held={uid:999,t:'lantern',lit:true}; g.enterMap('road', 6, 5, 'right', true); }")
        await pg.wait_for_timeout(1500); await dismiss(pg); await pg.screenshot(path=f"/tmp/{name}_road.png")
        await pg.evaluate("() => { const g = window.__grimoak.game; g.enterMap('square', 9, 7, 'down', true); g.M.ents.find(e=>e.t==='fusebox').fixed=true; g.updateTriggers(0); }")
        await pg.wait_for_timeout(1500); await dismiss(pg); await pg.screenshot(path=f"/tmp/{name}_square.png")
        await b.close()
        print(name, "errors:", errs[:5])
async def main():
    await run("desk", {"width":1280,"height":720}, False)
    await run("phone", {"width":390,"height":844}, True)
asyncio.run(main())
