#!/usr/bin/env python3
"""Anonymous owner's Portal -> both shipped demos -> return context, no network."""
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import urlsplit
import argparse, json, os, re, socket, subprocess

from playwright.sync_api import expect, sync_playwright

def run(a):
    a.out.mkdir(parents=True, exist_ok=True)
    with socket.socket() as bind:
        bind.bind(('127.0.0.1', 0))
        port = bind.getsockname()[1]
    server = subprocess.Popen(
        ['node', str(a.portal.resolve()/'preview.mjs')], stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT, text=True, env={**os.environ, 'PORT': str(port)},
    )
    receipt = {
        'checkedAtTaipei': datetime.now(timezone(timedelta(hours=8))).isoformat(),
        'manifest': json.loads((a.portal/'dist'/'portal-build.json').read_text())['version'],
        'cases': [],
    }
    try:
        line = server.stdout.readline()
        assert f'127.0.0.1:{port}' in line, line
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv('QA_CHROMIUM_BIN') or None, headless=True,
                args=['--disable-background-networking'])
            receipt['browser'] = browser.version
            modes = [(390, 844, 'touch'), (1280, 850, 'keyboard')]
            for host in ('127.0.0.1', 'localhost'):
                url = f'http://{host}:{port}'
                for w,h,mode in modes:
                    case = {'host': host, 'mobile': mode == 'touch', 'width': w, 'checks': {}, 'data': {}, 'external': [], 'errors': []}
                    receipt['cases'].append(case)
                    ctx = browser.new_context(viewport={'width':w,'height':h}, has_touch=w==390, reduced_motion='reduce')
                    def route(r):
                        if r.request.url.startswith(url + '/'):
                            r.continue_()
                        else:
                            case['external'].append(urlsplit(r.request.url).hostname)
                            r.abort()
                    ctx.route('**/*', route)
                    ctx.on('page', lambda p: p.on('pageerror', lambda e: case['errors'].append(str(e))))
                    p = ctx.new_page()
                    p.set_default_timeout(4500)
                    def ln(t): return p.get_by_role('link',name=t)
                    def bt(t): return p.get_by_role('button',name=t)
                    def h1(t): expect(p.get_by_role('heading', name=t, exact=True)).to_be_visible()
                    def ck(key, okay, details=None):
                        case['checks'][key] = bool(okay)
                        if details is not None: case['data'][key] = details
                    def do(el, link=False):
                        if mode == 'touch':
                            el.tap()
                        else:
                            goto = False
                            for _ in range(115):
                                if el.evaluate('e=>e===document.activeElement'):
                                    goto = True
                                    break
                                p.keyboard.press('Tab')
                            assert goto, 'keyboard could not reach ' + repr(el)
                            p.keyboard.press('Enter' if link else 'Space')
                    def snap(launch):
                        return launch.evaluate("""e=>{
                          const r=e.getBoundingClientRect(), c=getComputedStyle(e);
                          return {hash:location.hash,focus:document.activeElement===e,
                            activeTag:document.activeElement?.tagName,y:Math.round(scrollY),
                            top:Math.round(r.top),bottom:Math.round(r.bottom),height:innerHeight,
                            horizontal:document.documentElement.scrollWidth-innerWidth,
                            width:Math.round(r.width),focusStyle:c.outlineStyle,
                            hasFresh:new URLSearchParams(location.search).has('fresh-review')};
                        }""")
                    def screenshot(name):
                        if host == '127.0.0.1':
                            p.screenshot(path=a.out/f'{w}-{name}.png',animations='disabled')
                    def portal_return(which):
                        do(ln('Back to CryptBone Portal'),True)
                        p.wait_for_url(lambda x:urlsplit(x).path=='/' and 'fresh-review=1' in urlsplit(x).query)
                        h1('CryptBone')
                        # Defer has finished at load; compare the actual focused and visible element.
                        launch=ln(re.compile('^Launch '+which))
                        p.wait_for_load_state('load')
                        q=snap(launch)
                        screen=q['top']>=8 and q['bottom']<=q['height']-8
                        key='cryptcraft' if which=='CryptCraft' else 'specterflow'
                        ck(key+'_same_portal',q['hasFresh'] and q['horizontal']==0,q)
                        ck(key+'_context_restored',q['focus'] and screen and q['hash']=='#launch-'+key,q)
                        if mode=='keyboard':
                            ck(key+'_focus_visible',q['focus'] and q['focusStyle'] not in ('none','hidden'),q)
                        screenshot('portal-from-'+key)
                    try:
                        response=p.goto(url+'/')
                        ck('clean_anonymous_portal', response is not None and response.ok and p.evaluate('()=>!localStorage.length && !sessionStorage.length'))
                        h1('CryptBone')
                        with p.expect_popup() as opened: do(ln('Start clean review'),True)
                        original=p
                        p=opened.value
                        p.set_default_timeout(4500)
                        h1('CryptBone')
                        ck('new_review_without_stored_state', p.evaluate('()=>!localStorage.length && !sessionStorage.length'))
                        do(ln(re.compile('^Launch CryptCraft')),True)
                        p.wait_for_url(re.compile(r'/cryptcraft/.*fresh-review=1'))
                        h1('CryptCraft')
                        do(bt(re.compile('^IV. Cursed Mirror')))
                        expect(p.get_by_text('SOFTLOCK DETECTED',exact=True)).to_be_visible()
                        do(bt(re.compile('^Purify Softlock')))
                        do(bt(re.compile('^OPEN_VAULT ->')))
                        do(bt(re.compile('^ESCAPE_ARCH ->')))
                        expect(p.get_by_text('ESCAPED IN 2 MOVES!',exact=True)).to_be_visible()
                        ck('cryptcraft_actual_two_moves',True)
                        p.reload()
                        expect(p.get_by_text('ESCAPED IN 2 MOVES!',exact=True)).to_be_visible()
                        ck('cryptcraft_reload_keeps_anonymous_run',True)
                        portal_return('CryptCraft')
                        do(ln(re.compile('^Launch SpecterFlow')),True)
                        p.wait_for_url(re.compile(r'/specterflow/.*fresh-review=1'))
                        h1('SpecterFlow')
                        expect(p.get_by_role('status',name='Trace position')).to_contain_text('Step 3 / 3')
                        do(bt(re.compile('^Apply Fix:')))
                        expect(p.locator('.status-badge')).to_have_text(re.compile('^PURIFIED.*0 Poltergeists'))
                        ck('specterflow_actual_guard_fix',True)
                        portal_return('SpecterFlow')
                        ck('original_tab_not_modified',original.evaluate('()=>!localStorage.length && !sessionStorage.length'))
                    except Exception as e:
                        ck('flow_completed',False,str(e)[:650])
                        screenshot('unexpected')
                    ck('no_page_errors_or_outbound',not case['errors'] and not case['external'])
                    ctx.close()
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=7)
    checks = [v for c in receipt['cases'] for v in c['checks'].values()]
    receipt['passed'] = sum(checks)
    receipt['total'] = len(checks)
    (a.out/'PORTAL-RETURN.actual.json').write_text(json.dumps(receipt, indent=2)+'\n')
    for c in receipt['cases']:
        print(c['host'], c['width'], [x for x,v in c['checks'].items() if not v],flush=True)
    print('PASS',receipt['passed'],'/',receipt['total'],flush=True)
    return 0 if all(checks) else 1

if __name__ == '__main__':
    args=argparse.ArgumentParser(description=__doc__)
    args.add_argument('portal',type=Path)
    args.add_argument('out',type=Path)
    raise SystemExit(run(args.parse_args()))
