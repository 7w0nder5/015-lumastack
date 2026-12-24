"""Exercise a clean Microsoft Edge instance. Offline by default, no browser fallback."""
import argparse
import csv
import hashlib
from importlib.metadata import version
import io
import json
import math
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
EX = ROOT / 'examples'
parser = argparse.ArgumentParser()
parser.add_argument('--edge', required=True, type=Path)
parser.add_argument('--file', type=Path, default=ROOT / 'docs/index.html')
parser.add_argument('--public', type=Path, help='local FAIRmat test-data.dat')
parser.add_argument('--screens', type=Path)
parser.add_argument('--report', type=Path, help='write verification summary after all checks pass')
args = parser.parse_args()
if args.file.name == 'LumaStack.html':
    EX = args.file.resolve().parent / 'examples'
assert args.edge.is_file() and args.edge.name == 'msedge.exe'
url = args.file.resolve().as_uri()
errors, requests, exports = [], [], []
probes = 0
WIDTHS = [1440,1280,1024,768,390,320]
LANGUAGES = ['zh-CN','en']


def check(page):
    global probes
    probes += 1
    assert not errors, errors
    assert not requests, requests
    extra = page.evaluate('''() => {
      const nodes=[...document.querySelectorAll('body *')]
      const ids=nodes.map(n=>n.id).filter(Boolean)
      if (new Set(ids).size!==ids.length) return 'duplicate id'
      if (document.documentElement.scrollWidth<=innerWidth) return ''
      return nodes.filter(n=>n.getBoundingClientRect().right>innerWidth &&
        !n.closest('.table,#list')).map(n=>[n.tagName,n.id,n.className,n.getBoundingClientRect().right]).slice(0,6)
    }''')
    assert extra == '', (page.viewport_size, extra)


def exercise(page):
    def node(key):
        return page.locator('#'+key)

    def click(key):
        node(key).click()

    def fill(key, value):
        node(key).fill(str(value))

    def ready(key):
        try:
            node(key).wait_for(state='visible', timeout=18000)
        except Exception:
            print(page.locator('body').inner_text()[-600:], errors)
            raise
        check(page)

    def select(key, value):
        node(key).select_option(value)

    def pick(value):
        select('example', value)
        assert node('example').input_value() == value

    def tab(key):
        action = page.locator('[data-tab="'+key+'"]')
        action.click()
        assert action.get_attribute('aria-pressed') == 'true'
        check(page)

    def capture(name):
        if args.screens:
            args.screens.mkdir(parents=True, exist_ok=True)
            page.evaluate('window.scrollTo(0,0)')
            page.wait_for_timeout(200)
            page.screenshot(path=args.screens/(name+'.png'), full_page=True, animations='disabled')

    def download(key):
        with page.expect_download(timeout=8000) as event:
            click(key)
        item = event.value
        data = item.path().read_bytes()
        exports.append((item.suggested_filename, hashlib.sha256(data).hexdigest()))
        content = data.decode('utf-8')
        assert 'NaN' not in content and 'Infinity' not in content
        if item.suggested_filename.endswith('.json'):
            return json.loads(content)
        rows = list(csv.DictReader(io.StringIO(content)))
        assert rows and all(None not in r and None not in r.values() for r in rows)
        return rows

    def file(key, name):
        node(key).set_input_files(EX/name)

    def buffer(key, content):
        node(key).set_input_files(dict(name='test.json', mimeType='application/json', buffer=content.encode()))

    page.on('pageerror', lambda e: errors.append(str(e)[:500]))
    page.on('console', lambda m: errors.append(m.text[:400]) if m.type == 'error' else None)
    page.on('request', lambda r: requests.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    page.set_default_timeout(5000)
    page.goto(url)
    ready('readings')
    # Exercise the finder without loading a different dataset.
    browser_page = page
    browser_page.locator('#lab-find').click()
    search = browser_page.locator('#lab-finder input')
    rows = browser_page.locator('#lab-finder .lf-row')
    assert rows.count() >= 2 and 'undefined' not in browser_page.locator('#lab-finder').inner_text()
    search.press('ArrowUp')
    assert rows.last.evaluate("e => e.classList.contains('lf-current')")
    assert rows.last.get_attribute('target') == '_blank'
    search.fill('zzzz-no-matches')
    search.press('Enter')
    assert rows.count() == 0 and search.is_visible()
    search.fill('Angle map')
    assert rows.count() > 0
    search.press('Escape')
    assert not search.is_visible()
    # Invalid links must not replace the active experiment or survive a reload.
    current = browser_page.evaluate("location.hash")
    assert current
    for fragment in ['invalid-view', current + '/invalid-view/extra']:
        browser_page.evaluate("value => { location.hash = value }", fragment)
        browser_page.wait_for_function("previous => location.hash === previous", arg=current)


    check(page)
    assert '99.640%' in node('readings').inner_text()
    assert node('markerNm').input_value() == '1064'
    capture('mirror')
    click('help')
    ready('dialog')
    page.keyboard.press('Escape')
    assert not node('dialog').is_visible()
    saved = download('saveProject')
    assert saved == json.loads((EX/'mirror.json').read_text(encoding='utf8'))
    rows = download('spectrumCsv')
    assert len(rows) == 489 and math.isclose(float(rows[244]['R']), .99640, abs_tol=5e-6)
    click('markerRight')
    assert node('markerNm').input_value() == '1065'
    click('jump0')
    assert node('markerNm').input_value() == min(rows, key=lambda r:float(r['R']))['wavelengthNm']
    for view in ['compare', 'polar', 'angles', 'phase', 'delay', 'gdd', 'power']:
        select('trace', view)
        check(page)
    fill('startNm', 1309)
    assert node('saveProject').is_disabled()
    click('setSweep')
    ready('message')
    node('startNm').press('Escape')
    assert node('startNm').input_value() == '820' and node('saveProject').is_enabled()
    for key, value in [('startNm',1064),('stopNm',1064),('points',1)]:
        fill(key, value)
    click('setSweep')
    select('trace', 'resolution')
    ready('bandNotice')
    assert node('spectrumCsv').is_disabled()
    select('trace', 'phase')
    for pol in ['s', 'p']:
        select('phasePol', pol)
        for port in ['r', 't']:
            select('phasePort', port)
            result = download('spectrumCsv')
            assert len(result) == 1 and result[0]['delayFs'] == ''
            z = rows[244]
            angle = math.degrees(math.atan2(float(z[port+pol+'Im']), float(z[port+pol+'Re'])))
            assert abs(angle-float(result[0]['phaseDeg'])) < 1e-8
    click('undo')
    fill('d0', 123)
    node('d0').press('Enter')
    assert float(node('d2').input_value()) == 123 and node('example').input_value() == ''
    assert '修改前' in node('responseLegend').inner_text()
    click('undo')
    assert float(node('d2').input_value()) == saved['layers'][2]['thicknessNm']
    click('more0')
    click('duplicate')
    assert page.locator('.film-row').count() == 19
    click('more1')
    click('remove')
    assert page.locator('.film-row').count() == 18
    click('builder')
    fill('builderPairs', 3)
    click('builderGo')
    assert page.locator('.film-row').count() == 6
    click('library')
    fill('newName', '<b>Film</b>')
    select('newType', 'table')
    file('materialFile', 'custom-index.csv')
    click('addMaterial')
    node('dialog').wait_for(state='hidden')
    assert '<b>Film</b>' in node('mat0').inner_text()
    assert len(download('saveProject')['materials']) == 1
    buffer('projectFile', '{}')
    ready('message')
    file('projectFile', 'cavity.json')
    page.locator('h1').get_by_text('Telecom filter').wait_for()
    tab('field')
    ready('fieldStats')
    for mode in ['flux', 'absorptionPerNm', 'intensity']:
        select('fieldMode', mode)
    assert len(download('depthCsv')) == 23*161
    capture('field')
    pick('cavity')
    ready('bandpass')
    assert node('jump2').is_disabled() and '无明显起伏' in node('jump2').inner_text()
    assert '96.699%' in node('readings').inner_text() and '83.951%' in node('readings').inner_text()
    capture('bandpass')
    observed = download('spectrumCsv')
    assert len(observed) == 641 and sum(r['readT'] != '' for r in observed) == 573
    assert observed[0]['readR'] == '' and observed[-1]['readA'] == ''
    assert observed[320]['shape'] == 'gaussian' and observed[320]['fwhmNm'] == '5'
    assert abs(float(observed[320]['readT']) - .839506725) < 1e-8
    fill('markerNm', 1470)
    node('markerNm').press('Tab')
    assert '—' in node('readings').inner_text()
    click('jump1')
    assert node('markerNm').input_value() == '1550'
    for invalid in ['', .5, 200]:
        fill('bandWidth',invalid)
        ready('bandNotice')
        assert node('spectrumCsv').is_disabled()
        assert '83.951%' not in node('readings').inner_text()
    fill('bandWidth',2)
    assert '93.936%' in node('readings').inner_text() and not node('bandNotice').is_visible()
    select('lineShape','triangle')
    assert '94.131%' in node('readings').inner_text()
    select('readPower','A')
    assert '0.000%' in node('readings').inner_text() and 'e-' not in node('readings').inner_text()
    select('readPower','R')
    assert '5.869%' in node('readings').inner_text()
    click('language')
    assert node('lineShape').input_value() == 'triangle' and node('bandWidth').input_value() == '2'
    assert 'Reading R' in node('readings').inner_text()
    assert download('spectrumCsv')[320]['shape'] == 'triangle'
    click('language')
    fill('points',1281)
    click('setSweep')
    assert node('bandWidth').input_value() == '2' and node('readPower').input_value() == 'R'
    click('undo')
    assert '5.869%' in node('readings').inner_text()
    select('trace','power')
    assert 'readT' not in download('spectrumCsv')[0]
    pick('mirror')
    tab('angular')
    ready('mapped')
    capture('angle')
    assert len(download('mapCsv')) == 81
    fill('angles', 13)
    assert not node('mapped').is_visible()
    click('mapRun')
    ready('mapped')
    node('mapCanvas').click(position={'x':180, 'y':85})
    click('mapSet')
    assert float(node('angleDeg').input_value()) > 0
    pick('arc')
    tab('design')
    click('addGoal')
    click('saveGoal')
    assert page.locator('.goal').count() == 4
    click('g3')
    click('removeGoal')
    click('designRun')
    ready('designResult')
    run = download('designJson')
    assert run['after']['rms'] <= run['before']['rms'] and run['dense']['count'] == 963
    assert download('designProject') == run['project']
    click('designApply')
    assert download('saveProject') == run['project']
    pick('edge')
    click('designRun')
    ready('designResult')
    adaptive = download('designJson')
    assert not adaptive['rounds'][0]['pass'] and adaptive['dense']['pass']
    assert adaptive['rounds'][0]['added']
    capture('design')
    pick('audit')
    ready('reviewResults')
    assert '漏检' in node('reviewFlag').inner_text()
    assert node('reviewNm').inner_text().startswith('443.90625')
    capture('audit')
    assert len(download('reviewCsv')) == 1666
    assert download('reviewJson')['bands'][0]['missed']
    click('zoomBand')
    click('reviewNext')
    click('jumpWorst')
    click('reviewField')
    ready('fieldStats')
    assert node('startNm').input_value() == '443.90625'
    click('undo')
    ready('reviewResults')
    for case in ['refine','drift']:
        click('case-'+case)
        ready('reviewResults')
        assert '漏检' not in node('reviewFlag').inner_text()
    select('reviewGoal','1')
    fill('reviewOffset',-1)
    assert not node('reviewResults').is_visible()
    click('reviewRun')
    ready('reviewResults')
    assert node('reviewField').is_disabled()
    assert all(b['pass'] for b in download('reviewJson')['bands'])
    click('nextStudy')
    ready('experiment')
    ready('reviewResults')
    assert node('example').input_value() == 'robust'
    experiment = download('caseReport')
    assert experiment['nominalProcess']['drawsPerDesign'] == 65536
    assert experiment['doubleSpread']['drawsPerDesign'] == 32768
    guarded = download('saveProject')
    assert guarded['layers'] == json.loads((EX/'edge-guarded.json').read_text(encoding='utf8'))['layers']
    capture('robust')
    for case in ['outer', 'outerWide', 'all', 'allWide']:
        click('switch-'+case)
        ready('reviewResults')
        assert node('switch-'+case).get_attribute('aria-pressed') == 'true'
        assert int(node('reviewGoal').input_value()) == experiment['designs'][case]['limitingGoal'] - 1
        row = experiment['nominalProcess']['designs'][case]
        assert f"{100*row['passed']/65536:.3f}%" in node('switch-'+case).inner_text()
        assert ('未达标' in node('reviewFlag').inner_text()) == (case=='outerWide')
    click('rerunCase')
    ready('targetReserves')
    assert node('reserveMode').input_value() == 'individual'
    assert node('extra0').input_value() == '10' and node('extra1').input_value() == '1'
    assert node('drift').input_value() == '1'
    assert len(download('saveProject')['variables']) == 12
    fill('extra1',4)
    click('designRun')
    ready('feedback')
    assert 'below zero' in node('feedback').inner_text()
    fill('extra1',1)
    click('designRun')
    ready('designResult')
    recalculated = download('designJson')
    assert recalculated['goalReserves'] == [.1,.01] and recalculated['reserve'] is None
    assert all(s['pass'] for s in recalculated['scenarios'])
    assert '不足' in node('designAudit').inner_text()
    for actual, frozen in zip(recalculated['project']['layers'], guarded['layers'], strict=True):
        assert abs(actual['thicknessNm']-frozen['thicknessNm']) < 1e-5
    select('reserveMode','uniform')
    assert node('reserve').is_visible() and not node('designResult').is_visible()
    pick('robust')
    ready('experiment')
    click('backAudit')
    ready('reviewResults')
    assert node('reviewNm').inner_text().startswith('443.90625')
    pick('mirror')
    tab('process')
    fill('trials', 6000)
    click('processRun')
    click('cancel')
    assert not node('processResult').is_visible()
    assert '已取消' == node('feedback').inner_text()
    fill('trials', 128)
    click('processRun')
    ready('processResult')
    report = download('processJson')
    assert report['samples'] == 514 and report['coarseSamples'] == 66
    assert report['missedFailures'] == report['coarsePassed']-report['passed']
    assert len(report['rows']) == len(download('processCsv')) == 128
    assert [film['thicknessNm'] for film in download('worstProject')['layers']] == report['worst']['thicknessNm']
    fill('seed', 21)
    assert not node('processResult').is_visible()
    pick('oxide')
    ready('fitResult')
    capture('fit')
    fit = download('fitJson')
    assert abs(fit['solution']['valuesNm'][0]-103.4) < .05
    assert len(download('fitCsv')) == len(download('obsDownload')) == 306
    assert download('fitProject') == fit['project']
    click('fitScan')
    ready('scanResult')
    assert len(download('scanCsv')) == 151
    buffer('obsFile', 'wavelengthNm,angleDeg')
    ready('message')
    assert node('fitRun').is_disabled()
    file('obsFile', 'measurement.csv')
    click('fitRun')
    ready('fitResult')
    imported = download('fitJson')
    assert math.isclose(imported['solution']['valuesNm'][0], fit['solution']['valuesNm'][0], abs_tol=1e-7), (
        imported['solution']['valuesNm'], fit['solution']['valuesNm'])
    click('applyFit')
    assert download('saveProject') == imported['project']
    tab('fit')
    node('countsBox').locator('summary').click()
    click('countDemo')
    ready('countPreview')
    qc = download('countJson')
    assert qc['accepted'] == len(download('countCsv')) == 149
    assert qc['rejected'] == 4 and len(download('countTemplate')) == 153
    fill('countSnr', 20000)
    assert not node('countPreview').is_visible()
    click('countCheck')
    assert node('countApply').is_disabled()
    fill('countSnr', 10)
    click('countCheck')
    click('countApply')
    ready('fitResult')
    corrected = download('fitJson')
    assert corrected['calibration'] == qc
    assert abs(corrected['solution']['valuesNm'][0]-103.4) < .04
    node('countsBox').locator('summary').click()
    file('countFile','counts.csv')
    ready('countPreview')
    click('countApply')
    assert not node('fitResult').is_visible()
    click('fitRun')
    ready('fitResult')
    assert download('fitJson')['train']['count'] == 99
    if args.public:
        tab('fit')
        node('vaseFile').set_input_files(args.public)
        ready('fitResult')
        raw = download('fitJson')
        assert abs(raw['solution']['valuesNm'][0]-2.111578585) < 2e-6
        assert raw['weightMode'] == 'relative' and raw['information']['standardErrorsNm'] is None
        assert raw['reducedChiSquared'] is None and 'χ²' not in node('fitStats').inner_text()
        assert {r['angleDeg'] for r in raw['rows'] if r['role']=='check'} == {70}
        capture('public')
    # The phase response of two adjacent identical films only identifies their sum.
    split = json.loads((EX/'oxide.json').read_text(encoding='utf8'))
    split['layers'] = [dict(material='silica',thicknessNm=d) for d in [40,60]]
    split['variables'] = [dict(layers=[i],minNm=1,maxNm=200) for i in [1,2]]
    buffer('projectFile', json.dumps(split))
    ready('d1')
    tab('fit')
    file('obsFile','measurement.csv')
    click('fitRun')
    ready('fitResult')
    assert node('fitProject').is_disabled() and node('applyFit').is_disabled()
    assert download('fitJson')['fullRank'] is False
    # Cancel during the very first expensive gradient computation.
    split['layers'] = saved['layers']*11 + saved['layers'][:2]
    split['variables'] = [saved['variables'][0]]
    split['sweep'] = dict(startNm=550,stopNm=550,points=1,angleDeg=0,polarization='s')
    buffer('projectFile', json.dumps(split))
    node('d199').wait_for(state='attached')
    tab('fit')
    rows = ['wavelengthNm,angleDeg,channel,value,sigma,role']
    rows.extend(f'550,{i/200},R,0.2,0.01,fit' for i in range(12000))
    buffer('obsFile','\n'.join(rows))
    fill('fitStarts',1)
    fill('fitIterations',1)
    click('fitRun')
    page.wait_for_timeout(90)
    node('cancel').click(timeout=2000)
    assert node('feedback').inner_text() == '已取消'
    assert not node('fitResult').is_visible()
    # Abandoning an in-flight large import leaves the prior project untouched.
    big = {**split,'sweep':dict(startNm=450,stopNm=900,points=10001,angleDeg=0,polarization='s')}
    buffer('projectFile', json.dumps(big))
    ready('preparing')
    click('prepareCancel')
    assert download('saveProject') == split
    big['sweep']['points'] = 501
    buffer('projectFile', json.dumps(big))
    node('points').wait_for(state='visible')
    expect(node('points')).to_have_value('501', timeout=18000)
    assert len(download('spectrumCsv')) == 501
    pick('bias')
    ready('compareResult')
    comparison = download('compareReport')
    assert comparison['change']['material'] == 'silicaFilm'
    assert abs(comparison['shiftsNm'][0]+.038096) < .00001
    capture('bias')
    click('language')
    ready('compareResult')
    assert 'Synthetic' in node('obsName').inner_text()
    click('language')
    ready('compareResult')
    select('compareKind','angle')
    assert not node('compareResult').is_visible()
    click('compareRun')
    ready('compareResult')
    assert download('compareReport')['change']['offsetDeg'] == .05
    select('compareKind','substrate')
    select('compareMaterial','silicon')
    click('compareRun')
    ready('feedback')
    assert not node('compareResult').is_visible()
    pick('detector')
    ready('photoResults')
    click('lightExample')
    ready('photoResults')
    photo = download('lightJson')
    assert abs(photo['result']['currentMAcm2']-18.534194646) < 1e-7
    assert len(download('lightCsv')) == 351
    select('lightType','table')
    file('lightFile','led.csv')
    click('lightRun')
    ready('photoResults')
    power = download('lightJson')['result']['currentMAcm2']
    fill('collection',42.5)
    click('lightRun')
    ready('photoResults')
    assert math.isclose(download('lightJson')['result']['currentMAcm2'],power*.5)
    pick('sensor')
    ready('senseResults')
    assert len(download('senseCsv')) == 521
    assert '147.2' in node('senseRead').inner_text()
    capture('sensor')
    pick('window')
    ready('plateResults')
    assert len(download('plateCsv')) == 401
    for lang in LANGUAGES:
        if lang == 'en':
            click('language')
        assert page.locator('html').get_attribute('lang') == lang
        for width in WIDTHS:
            page.set_viewport_size({'width':width, 'height':900})
            for preset in ['arc','mirror','cavity','oxide','detector','sensor','window','splitter','gaas','edge']:
                pick(preset)
                check(page)
                if preset == 'cavity':
                    ready('bandpass')
                    assert '83.951%' in node('readings').inner_text()
                    if width == 390 and lang == 'zh-CN':
                        capture('bandpass-mobile')
                if width <= 390 and preset in ['oxide','sensor','detector']:
                    ready({'oxide':'fitResult','sensor':'senseResults','detector':'photoResults'}[preset])
            pick('mirror')
            for lab in ['spectra','field','angular','design','review','fit','process','photo','sensor','window']:
                tab(lab)
            pick('robust')
            ready('experiment')
            ready('reviewResults')
            if width == 390 and lang == 'zh-CN':
                capture('robust-mobile')
            click('rerunCase')
            ready('targetReserves')
            pick('audit')
            ready('reviewResults')
            if width == 390 and lang == 'zh-CN':
                capture('audit-mobile')
            click('library')
            ready('dialog')
            click('closeDialog')
    check(page)
    page.goto(url+'?lang=en#audit')
    ready('reviewResults')
    assert page.locator('html').get_attribute('lang') == 'en'
    assert 'A failure between' in node('reviewFlag').inner_text()
    page.goto(url+'?lang=en&case=2#robust')
    ready('experiment')
    assert '12 free' in node('switch-allWide').inner_text()
    check(page)
    print(f'{probes} page checks, {len(exports)} downloads, {len(requests)} network requests, {len(errors)} page errors')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(args.edge.resolve()), headless=True)
        try:
            print('Microsoft Edge', browser.version)
            exercise(browser.new_page(viewport={'width':1440,'height':980},accept_downloads=True,offline=True))
            if args.report:
                summary = dict(edge=browser.version, playwright=version('playwright'), html=args.file.name,
                               sha256=hashlib.sha256(args.file.read_bytes()).hexdigest(), offline=True,
                               publicFileChecked=args.public is not None, languages=LANGUAGES, widths=WIDTHS,
                               pageChecks=probes, downloads=len(exports), networkRequests=len(requests),
                               pageErrors=len(errors), exportedFiles=sorted(set(name for name, digest in exports)))
                args.report.write_text(json.dumps(summary, indent=2)+'\n', encoding='utf8', newline='\n')
        finally:
            browser.close()
