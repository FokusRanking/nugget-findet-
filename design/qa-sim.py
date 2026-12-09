import sys, json, os
from playwright.sync_api import sync_playwright
W,H,scheme,tag=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3],sys.argv[4]
OUT='/tmp/wa/sim'; os.makedirs(OUT,exist_ok=True)
AUDIT=r"""(()=>{const vis=e=>{const r=e.getBoundingClientRect();if(r.width<1||r.height<1)return false;const cs=getComputedStyle(e);if(cs.visibility==='hidden'||+cs.opacity<.05||cs.display==='none')return false;let p=e;while(p){const c=getComputedStyle(p);if(+c.opacity<.05)return false;p=p.parentElement}return r.bottom>0&&r.right>0&&r.top<innerHeight&&r.left<innerWidth};
const lab=e=>((e.getAttribute('aria-label')||e.innerText||e.className||e.tagName)+'').replace(/\s+/g,' ').trim().slice(0,34);
const small=new Set(),clip=new Set(),tiny=new Set(),off=new Set(),unl=new Set();
for(const e of document.querySelectorAll('button,a[href],[role=button],input,select,textarea')){if(!vis(e))continue;const r=e.getBoundingClientRect();if(r.height<30||r.width<30)small.add(lab(e)+` ${Math.round(r.width)}x${Math.round(r.height)}`);if(!(e.getAttribute('aria-label')||e.innerText.trim()||e.title||e.getAttribute('placeholder')))unl.add(e.outerHTML.slice(0,70))}
for(const e of document.querySelectorAll('body *')){if(e.closest('svg,#map,.maplibregl-marker'))continue;if(!vis(e))continue;const cs=getComputedStyle(e),r=e.getBoundingClientRect();
 const own=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
 if(own&&parseFloat(cs.fontSize)<11)tiny.add(e.textContent.trim().slice(0,24)+' '+cs.fontSize);
 if(own&&e.scrollWidth>e.clientWidth+2&&cs.overflowX!=='visible'&&cs.textOverflow!=='ellipsis')clip.add(e.textContent.trim().slice(0,30));
 if(r.right>innerWidth+2&&r.width<innerWidth&&!e.closest('.chips,.chiprow,.hscroll,[class*=scroll],[class*=chips]')&&getComputedStyle(e).position!=='fixed')off.add(lab(e)+' r='+Math.round(r.right));}
const f=s=>[...s].slice(0,14);return {small:f(small),clip:f(clip),tiny:f(tiny),offscreen:f(off),unlabeled:f(unl)}})()"""
res=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    ctx=b.new_context(viewport={'width':W,'height':H}, device_scale_factor=2, color_scheme=scheme, has_touch=False, geolocation={'latitude':52.1205,'longitude':11.6276,'accuracy':30}, permissions=['geolocation'])
    ctx.add_init_script("try{localStorage.setItem('nf-welcome-v13','true')}catch(e){}")
    pg=ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append('uncaught '+str(e)[:240])); pg.on('console', lambda m: m.type=='error' and 'TUNNEL' not in m.text and errs.append(m.text[:200]))
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(12000)
    def shot(name, wait=1800):
        pg.wait_for_timeout(wait); f=f'{OUT}/{tag}-{name}.png'; pg.screenshot(path=f)
        a=pg.evaluate(AUDIT); a['step']=name; a['errors']=errs[:]; errs.clear(); res.append(a)
    def esc():
        pg.keyboard.press('Escape'); pg.wait_for_timeout(700); n=pg.evaluate("document.querySelectorAll('.modal:not(.closing)').length")
        pg.evaluate("window.__nfT && __nfT.Modal.closeAll()"); pg.wait_for_timeout(300); return n
    def click(sel):
        try: pg.click(sel, timeout=4000); return True
        except Exception as e: errs.append('CLICK '+sel+' '+str(e)[:80]); return False
    def large():
        if W>=900: return
        bb=None
        for g in pg.query_selector_all('.grabber'):
            bb=g.bounding_box()
            if bb and bb['width']>0: break
        if not bb: return pg.mouse.move(bb['x']+bb['width']/2,bb['y']+4); pg.mouse.down(); pg.mouse.move(bb['x']+bb['width']/2,60,steps=12); pg.mouse.up()
    shot('01-heute')
    large(); shot('02-heute-gross')
    click('#tabbar button[data-tab=gebiete]'); shot('03-gebiete')
    click('.page:not([hidden]) .trow'); shot('04-gebiet-detail',2600)
    large(); shot('05-gebiet-detail-gross')
    click('#tabbar button[data-tab=planen]'); shot('06-mission')
    click('#tabbar button[data-tab=mehr]'); shot('07-mehr')
    click('#tabbar button[data-tab=brain]'); pg.wait_for_timeout(600)
    click('#btn-layers'); shot('08-ebenen'); res[-1]['modal_after_esc']=esc()
    click('#legend'); shot('09-legende'); esc()
    click('#btn-time'); shot('10-tagesverlauf',2500); click('#btn-time'); esc()
    click('#btn-draw'); shot('11-gebiet-pruefen'); esc(); esc()
    click('#btn-locate'); shot('12-standort',3000)
    click('#btn-brain'); shot('13-brain',3500); esc()
    print(json.dumps(res,ensure_ascii=False))
    b.close()
