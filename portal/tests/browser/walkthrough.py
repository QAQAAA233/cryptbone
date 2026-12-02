"""walk.py <base url> <outdir> <desktop|phone>  Both walkthroughs from the portal page, with screenshots and assertions."""
import sys, re, json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
base, out, mode = sys.argv[1], Path(sys.argv[2]), sys.argv[3]
out.mkdir(parents=True, exist_ok=True)
size = {'desktop': (1440, 900), 'phone': (390, 844)}[mode]
log = []
with sync_playwright() as p:
    b = p.chromium.launch()
    cx = b.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=2 if mode == 'phone' else 1, has_touch=mode == 'phone', is_mobile=mode == 'phone')
    cx.grant_permissions(['clipboard-read', 'clipboard-write'])
    pg = cx.new_page()
    pg.on('console', lambda m: log.append(('console', m.type, m.text)) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: log.append(('pageerror', str(e))))
    pg.on('response', lambda r: log.append(('http', r.status, r.url)) if r.status >= 400 else None)
    n = [0]
    def shot(name, full=False):
        n[0] += 1
        pg.wait_for_timeout(350)
        pg.screenshot(path=str(out / f'{mode}_{n[0]:02d}_{name}.png'), full_page=full)
        w = pg.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        if w > 0: log.append(('overflow', name, w))
    btn = lambda t: pg.get_by_role('button', name=re.compile(t, re.I)).first
    pg.goto(base); pg.wait_for_load_state('networkidle')
    build = pg.locator('.preview-build code').inner_text()
    shot('portal', True)
    # ---- WraithTrace
    pg.get_by_role('link', name=re.compile('Open WraithTrace')).click(); pg.wait_for_load_state('networkidle')
    shot('wt_start', mode == 'phone')
    btn('^Replay Trace').click()
    pg.wait_for_timeout(4500)
    shot('wt_replayed')
    expect(pg.get_by_text(re.compile(r'1\s*→\s*2')).first).to_be_visible()
    btn('Apply Fix').click(); shot('wt_fixed')
    expect(pg.get_by_text(re.compile('Purified', re.I)).first).to_be_visible()
    btn('Export verdict').click(); shot('wt_verdict')
    txt = pg.locator('.export-pre').inner_text()
    assert txt.startswith('**VERIFIED**') and 'The edit removed the failure' in txt, txt[:200]
    btn('Copy verdict').click(); shot('wt_copied')
    assert pg.evaluate('navigator.clipboard.readText()') .replace('\r\n', '\n').strip() == txt.strip()
    btn('^Close').click()
    pg.get_by_role('link', name='Back to CryptBone').click(); pg.wait_for_load_state('networkidle')
    # ---- CryptCraft
    pg.get_by_role('link', name=re.compile('Open CryptCraft')).click(); pg.wait_for_load_state('networkidle')
    shot('cc_start', mode == 'phone')
    btn('Cursed Mirror').click(); shot('cc_locked')
    expect(pg.get_by_text('SOFTLOCK DETECTED').first).to_be_visible()
    btn('Purify Softlock').click(); btn('OPEN_VAULT').click(); btn('ESCAPE_ARCH').click(); shot('cc_escaped')
    expect(pg.get_by_text(re.compile('ESCAPED IN 2 MOVES')).first).to_be_visible()
    btn('Copy Verdict').click(); shot('cc_copied')
    v = pg.evaluate('navigator.clipboard.readText()')
    assert v.startswith('**ESCAPE PROVEN**') and '`OPEN_VAULT` guard: `silverKey` → (always open)' in v, v[:300]
    btn('Guttering Nave').click(); shot('cc_room5')
    for e in ['DESCEND_CRYPT', 'DROP_TO_UNDERCROFT', 'CRAWL_EAST', 'BACK_TO_VESTRY', 'WALK_TO_CHANCEL', 'OPEN_SANCTUARY']: btn(e).click()
    expect(pg.get_by_text(re.compile('ESCAPED IN 6 MOVES')).first).to_be_visible()
    shot('cc_room5_out')
    b.close()
print(json.dumps({'mode': mode, 'build': build, 'shots': n[0], 'issues': log}, ensure_ascii=False, indent=1))
