"""Optional development-only browser regression tests (Playwright + Chromium)."""
import subprocess, sys, time, re, os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
p=subprocess.Popen([sys.executable,'-u',str(root/'tools/start_local_server.py'),'--port','0','--open','none','--no-control-prompt'],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
try:
    url=re.search(r'http://[^\s]+',p.stdout.readline()).group()
    with sync_playwright() as w:
        browser=w.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':900,'height':700}); errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto(url); page.wait_for_timeout(350)
        editor=page.locator('#editor'); editor.click(); page.keyboard.type('alpha'); page.keyboard.press('Escape');page.keyboard.press('Enter');page.keyboard.press('Enter');page.wait_for_timeout(250)
        print('native HTML:',editor.inner_html())
        projection='''async () => {const m=await import('/js/core/text-buffer.js');return m.extractEditorText(document.querySelector('#editor'));}'''
        assert page.evaluate(projection)=='alpha\n\n',page.evaluate(projection)
        page.keyboard.press('Escape');page.keyboard.press('Control+ArrowUp');page.wait_for_timeout(150)
        assert page.evaluate(projection)=='alpha\n\nalpha',page.evaluate(projection)
        # Set controlled DOM cases including wrapped lines and blank terminal blocks.
        for html, expected in [('one<div>two</div><div><br></div>','one\ntwo\n'),('<div>one</div><div><br></div><div><br></div>','one\n\n'),('one<br><br>','one\n'),('one\n\n','one\n\n')]:
            editor.evaluate('(e,h)=>e.innerHTML=h',html);assert page.evaluate(projection)==expected,(html,page.evaluate(projection),expected)
        editor.evaluate("e=>e.textContent='history\\n'+'z'.repeat(300)");page.keyboard.press('Escape');page.keyboard.press('Control+ArrowUp');assert page.evaluate(projection)=='history\nhistory',page.evaluate(projection)
        page.keyboard.press('Control+ArrowDown');assert page.evaluate(projection)=='history\n'+'z'*300
        editor.evaluate("e=>e.innerHTML='alpha<div>alpine</div><div>beta</div><div>al</div>'");page.keyboard.press('Escape');page.keyboard.press('Alt+ArrowUp');assert page.evaluate(projection).endswith('\nalpine');page.keyboard.press('Alt+ArrowUp');assert page.evaluate(projection).endswith('\nalpha');page.keyboard.press('Alt+ArrowDown');page.keyboard.press('Alt+ArrowDown');assert page.evaluate(projection).endswith('\nal')
        page.locator('#settingsButton').click(); checks=page.locator('#commandContextSwitches input[type=checkbox]');assert checks.count()>0
        for check in checks.all():check.uncheck()
        assert checks.evaluate_all('(xs)=>xs.every(x=>!x.checked)')
        page.locator('#debugButton').click();assert page.locator('#debugLevel').is_visible();page.locator('#debugLevel').select_option('trace');page.locator('#snapshotButton').click()
        page.locator('#serverButton').click();page.wait_for_timeout(400);assert 'Online' in page.locator('#serverConnectionState').inner_text(),page.locator('#serverControlMessage').inner_text()
        assert not errors,errors
        browser.close();print('browser regression checks passed')
finally:
    p.terminate();p.wait(timeout=5)
