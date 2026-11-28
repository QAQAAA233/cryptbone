#!/usr/bin/env python3
"""Actual two-app cold-entry navigation, browser file picker, practice edit recovery."""
import argparse, re, hashlib, json, functools, threading, http.server
from pathlib import Path
from urllib.parse import urlsplit
from datetime import datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect
a=argparse.ArgumentParser();a.add_argument('dist',type=Path);a.add_argument('out',type=Path);a.add_argument('--chromium',required=True);a.add_argument('--phase',choices=['red','green'],required=True);a=a.parse_args()
a.out.mkdir(parents=True)
now=lambda:datetime.now(ZoneInfo('Asia/Taipei')).isoformat(timespec='milliseconds')
sha=lambda blob:hashlib.sha256(blob).hexdigest()
start=now()
m=json.loads((a.dist/'portal-build.json').read_bytes())
assert all(sha((a.dist/key).read_bytes())==val for key,val in m['assets'].items())
class Server(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*xs):pass
    def end_headers(self):
        # Mirror the exact owner preview entry headers to exercise its real navigation control.
        role={'/':'portal','/cryptcraft/':'cryptcraft','/specterflow/':'specterflow'}.get(urlsplit(self.path).path)
        if role:
            self.send_header('X-CryptBone-Entry',role)
            self.send_header('X-CryptBone-Build',m['version'])
        super().end_headers()
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Server,directory=str(a.dist.resolve())))
t=threading.Thread(target=s.serve_forever,daemon=True);t.start()
url=f'http://127.0.0.1:{s.server_port}/'
rows=[]
try:
  with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=a.chromium,headless=True,args=['--disable-background-networking','--no-sandbox','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=127.0.0.1'])
    for width in (390,1280):
      c=browser.new_context(viewport={'width':width,'height':850},has_touch=width==390,is_mobile=width==390,accept_downloads=True)
      outgoing=[];errors=[];checks={};snaps={};fail_next_switch=[False]
      def route(r):
        request=r.request
        if request.url.startswith(url) and request.method in ('GET','HEAD'):
          if fail_next_switch[0] and request.method=='HEAD' and urlsplit(request.url).path=='/cryptcraft/':
            fail_next_switch[0]=False
            r.fulfill(status=503,content_type='text/plain',body='')
          else:r.continue_()
        else:outgoing.append([request.method,urlsplit(request.url).hostname]);r.abort()
      c.route('**/*',route)
      c.on('page',lambda q:q.on('pageerror',lambda e:errors.append(str(e))))
      p=c.new_page();p.set_default_timeout(4200)
      def act(loc):
        expect(loc).to_be_visible()
        if width==390:loc.tap()
        else:
          for j in range(180):
            if loc.evaluate('e=>document.activeElement===e'):
              p.keyboard.press('Enter');return
            key='Shift+Tab' if (j//60)%2 else 'Tab'
            p.keyboard.press(key)
          raise AssertionError(f'Cannot reach {loc}')
      def B(name):return p.get_by_role('button',name=name,exact=isinstance(name,str))
      def L(name):return p.get_by_role('link',name=name,exact=isinstance(name,str))
      def heading(text):expect(p.get_by_role('heading',name=text,exact=True)).to_be_visible()
      def check_room(steps,silver):
        expect(p.locator('.hud-row').filter(has_text='Moves Taken')).to_contain_text(f'{steps} (Par')
        expect(p.locator('.hud-row').filter(has_text='silverKey')).to_contain_text('true' if silver else 'false')
      def capture(name,focus=None):
        if focus:focus.scroll_into_view_if_needed()
        out=a.out/f'{width}-{name}.png';p.screenshot(path=out,animations='disabled')
        snaps[name]={'file':out.name,'sha256':sha(out.read_bytes())}
      def saved(key):return p.evaluate('(k)=>sessionStorage.getItem(k)',key)
      assert p.goto(url).ok
      with p.expect_popup() as opened:act(L('Start clean review'))
      original=p;p=opened.value;p.set_default_timeout(4200)
      act(L(re.compile('^Launch CryptCraft')));p.wait_for_url(re.compile(r'/cryptcraft/'));heading('CryptCraft')
      act(B(re.compile('^IV. Cursed Mirror')));act(B(re.compile('^Purify Softlock')));act(B(re.compile('^OPEN_VAULT ->')))
      check_room(1,True)
      ck='cryptbone.cryptcraft.campaign.v1'
      checkpoint=saved(ck);assert checkpoint and len(json.loads(checkpoint)['saves'])==1
      with p.expect_download() as grab:act(B('Download Current Run Evidence'))
      wrong=grab.value.path().read_bytes();assert json.loads(wrong)['format']=='cryptcraft.played-run'
      field=p.locator('#studio-c4_enter_vault-guard');before=field.input_value();assert before=='',repr(before)
      phase_green=a.phase=='green'
      field.fill('(')
      expect(field).to_have_attribute('aria-invalid','true')
      expect(p.get_by_text('Unfinished rules. Finish editing before taking another door.',exact=True)).to_be_visible()
      expect(B('Download Current Run Evidence')).to_be_disabled()
      checks['incompleteGuardNeverAuthorizesDoorOrExport']=B(re.compile('^ESCAPE_ARCH ->')).count()==0
      check_room(1 if phase_green else 0,phase_green)
      checks['stillHasTheSameSavedBuiltInBytesDuringInvalidEdit']=saved(ck)==checkpoint
      capture('01-invalid-guard',field)
      field.fill(before);expect(field).to_have_attribute('aria-invalid','false')
      check_room(1 if phase_green else 0,phase_green)
      checks['correctingTypingRetainsPracticeMove']=phase_green
      if phase_green:
        act(B(re.compile('^ESCAPE_ARCH ->')))
        expect(p.get_by_text('PRACTICE ESCAPE IN 2 MOVES — NOT SAVED',exact=True)).to_be_visible()
        capture('02-practice-escaped',p.get_by_text('PRACTICE ESCAPE IN 2 MOVES — NOT SAVED',exact=True))
        field.fill('(')
        expect(p.get_by_text('PRACTICE ESCAPE IN 2 MOVES — NOT SAVED',exact=True)).to_have_count(0)
        expect(B('Download Current Run Evidence')).to_be_disabled()
        field.fill(before)
        expect(p.get_by_text('PRACTICE ESCAPE IN 2 MOVES — NOT SAVED',exact=True)).to_be_visible()
        field.fill('false');expect(field).to_have_attribute('aria-invalid','false')
        check_room(0,False)
        expect(p.get_by_text(re.compile('Previous moves did not replay under the new rules'))).to_be_visible()
        checks['validIncompatibleEditStillInvalidatesEarlierMove']=True
      else:
        expect(B(re.compile('^ESCAPE_ARCH ->'))).to_have_count(0)
        capture('02-corrected-but-run-lost',field)
      checks['savedBuiltInUnchangedAfterRecovery']=saved(ck)==checkpoint
      act(L('Back to CryptBone Portal'));act(L(re.compile('^Launch SpecterFlow')));p.wait_for_url(re.compile(r'/specterflow/'));heading('SpecterFlow')
      act(B(re.compile('Invariant Violated')).first)
      act(B('|<'));act(B('Next'));act(B('Next'))
      trace=p.get_by_role('status',name='Trace position')
      expect(trace).to_contain_text('Step 2 / 3')
      act(B('Save replay position'))
      sk='cryptbone.specterflow.replay.v1';bookmark=saved(sk);assert json.loads(bookmark)['step']==2
      act(B('Export PBT Suite & Kiro Spec'));act(B('Machine JSON'))
      with p.expect_download() as right:act(B('Download file'))
      machine=right.value.path().read_bytes();assert len(json.loads(machine)['nodes'])>0
      act(B('Close'));act(B('Open machine JSON'))
      dlg=p.get_by_role('dialog',name='Open machine JSON')
      picker=dlg.locator('input[type=file]')
      submit=dlg.get_by_role('button',name='Open in editor',exact=True)
      picker.set_input_files({'name':'cryptcraft-evidence.json','mimeType':'application/json','buffer':wrong})
      expect(dlg).to_contain_text('Your machine was not changed.')
      expect(submit).to_be_disabled()
      expect(trace).to_contain_text('Step 2 / 3')
      assert saved(sk)==bookmark
      capture('03-wrong-file-keeps-specterflow',dlg)
      picker.set_input_files({'name':'specterflow-machine.json','mimeType':'application/json','buffer':machine})
      expect(dlg).to_contain_text('This machine is already open. Your current trace is unchanged.')
      expect(submit).to_be_disabled()
      act(dlg.get_by_role('button',name='Cancel',exact=True))
      expect(trace).to_contain_text('Step 2 / 3')
      checks['wrongFileThenCorrectFileLeaveSpecterTraceAndSavedCheckpoint']=saved(sk)==bookmark
      act(L('Back to CryptBone Portal'));p.wait_for_url(re.compile(r'/\?fresh-review=1#launch-specterflow$'));heading('CryptBone')
      fail_next_switch[0]=True
      launch=L(re.compile('^Launch CryptCraft'))
      act(launch)
      failed=p.get_by_text('This local entry was not available. Start the same preview and try again.',exact=True)
      expect(failed).to_be_visible()
      assert not fail_next_switch[0] and urlsplit(p.url).path=='/'
      checks['failedSwitchLeavesPortalAndBothSavedSessionsIntact']=saved(ck)==checkpoint and saved(sk)==bookmark
      capture('04-switch-failed-saves-preserved',failed)
      act(launch);p.wait_for_url(re.compile(r'/cryptcraft/'));heading('CryptCraft')
      check_room(1,True)
      checks['switchBackRestoresSameCryptBuiltInSave']=saved(ck)==checkpoint
      checks['originalTabHasNoReviewSave']=original.evaluate('()=>localStorage.length===0 && sessionStorage.length===0')
      assert not errors and not outgoing and all(v for k,v in checks.items() if k!='correctingTypingRetainsPracticeMove')
      rows.append({'width':width,'checks':checks,'outbound':outgoing,'errors':errors,'screens':snaps})
      c.close()
    browser.close()
finally:
  s.shutdown();s.server_close();t.join(3)
rec={'before':start,'after':now(),'phase':a.phase,'build':m['version'],'manifestSHA256':sha((a.dist/'portal-build.json').read_bytes()),'checks':rows}
(a.out/'KIRO-DUAL-SAFE-RETRY.actual.json').write_text(json.dumps(rec,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(json.dumps({'time':rec['after'],'phase':a.phase,'build':m['version'],'results':[x['checks'] for x in rows]},ensure_ascii=False))
