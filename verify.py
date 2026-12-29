"""Strict SAQL storefront check. Run from a clean, local project folder."""
import sys,os,json
from pathlib import Path
from audit import audit,root,folder,check
from native import digest
from playwright.sync_api import sync_playwright
def verify():
    (folder/'browser.json').unlink(missing_ok=True)
    report=audit()
    allowed={(folder/k).as_uri() for k in report['assets']}
    # الصور الفوتوغرافية الحقيقية الموثّقة في photos.json (باستثناء موثّق)
    allowed|={(root/k).as_uri() for k in json.loads((root/'photos.json').read_text('utf8'))}
    steps=json.loads((root/'journey.json').read_text('utf8'))
    stages=[step.get('stage') for step in steps]
    check('catalog' in stages and 'cart' in stages and stages.index('catalog')<stages.index('cart'),'catalog then cart required')
    scene=json.loads((folder/'scene.js').read_text('utf8').split('=',1)[1].strip()[:-1])
    expected=[len(m['indices']) for m in scene['parts']]
    # مشهد قطعة المنتج داخل النافذة المنبثقة (p1 هي قطعة رحلة الاختبار)
    modal_parts=[m for m in scene['parts'] if m['id'].startswith('p1_')]
    modal_expected=[len(m['indices']) for m in modal_parts]
    check(modal_expected,'C++ scene has no p1 parts')
    with sync_playwright() as pw:
        channel=os.environ.get('SAQL_BROWSER') or ('msedge' if sys.platform=='win32' else None)
        b=pw.chromium.launch(channel=channel,headless=True)
        results=[]
        for width,height in [(1440,900),(390,844)]:
            errors=[];requests=set()
            p=b.new_page(viewport={'width':width,'height':height},reduced_motion='reduce')
            p.set_default_timeout(4500)
            p.on('pageerror',lambda e:errors.append(str(e)))
            p.on('request',lambda r:requests.add(r.url.split('?')[0]) if r.resource_type in ['image','media'] else None)
            p.add_init_script("""const draw=WebGL2RenderingContext.prototype.drawElements;
            window.saqlDraws=new WeakMap();
            WebGL2RenderingContext.prototype.drawElements=function(...args){
              const result=draw.apply(this,args);
              if(args[0]===this.TRIANGLES){
                const counts=saqlDraws.get(this.canvas)||[];
                counts.push(args[1]);if(counts.length>50000)counts.splice(0,10000);
                saqlDraws.set(this.canvas,counts)
              }
              return result
            }""")
            def inspect():
                urls=p.evaluate("""()=>Array.from(document.images,i=>i.currentSrc||i.src).filter(Boolean)""")
                bad={u.split('?')[0] for u in urls if u}|requests
                check(not bad-allowed,'non-native images '+str(bad-allowed)[:220])
                check(not errors,str(errors))
            p.goto((root/'index.html').as_uri())
            p.wait_for_timeout(550)
            inspect()

            # بطل الصفحة الرئيسية: صورة فوتوغرافية حقيقية بدل مشهد WebGL2
            hero=p.locator('#heroPhoto')
            hero.wait_for(state='visible')
            r=hero.bounding_box()
            visible=max(0,min(width,r['x']+r['width'])-max(0,r['x']))*max(0,min(height,r['y']+r['height'])-max(0,r['y']))
            check(visible>.09*width*height,'hero photo must be in first viewport')
            check(hero.evaluate('i=>i.naturalWidth>0&&i.naturalHeight>0'),'hero photo failed to decode')
            hero_src=hero.evaluate('i=>(i.currentSrc||i.src).split("?")[0]')
            check(hero_src in allowed,'hero photo is not a documented asset '+hero_src)
            check(p.locator('#heroScene').count()==0,'WebGL hero canvas must be replaced by the photo')

            # قسم المنتجات يظهر مباشرة بعد الصفحة الرئيسية
            order=p.evaluate("""()=>{
              const sec=(el)=>el?Array.from(document.querySelectorAll('main > section')).indexOf(el):-1;
              return {hero:sec(document.querySelector('.hero')),
                      products:sec(document.querySelector('#products')),
                      features:sec(document.querySelector('.features'))};
            }""")
            check(order['hero']>=0 and order['products']==order['hero']+1,'products must sit right after the hero')
            check(order['features']==-1,'the "أسعار شفافة" features block must be removed')

            style=p.add_style_tag(content='*{animation-play-state:paused!important;transition:none!important}')
            before=p.screenshot()
            css=hero.evaluate('el=>{const old=el.style.cssText;el.style.setProperty("opacity","0","important");return old}')
            check(p.screenshot()!=before,'hero photo is invisible')
            hero.evaluate('(el,s)=>el.style.cssText=s',css)
            style.evaluate('s=>s.remove()')
            checked=[]
            modal_checked=False
            for step in steps:
                if 'click' in step:p.locator(step['click']).first.click()
                if 'wait' in step:p.locator(step['wait']).first.wait_for(state='visible')
                p.wait_for_timeout(350)
                inspect()
                if step.get('stage') in ['catalog','cart']:
                    check(step.get('items'),'declare each expected product view')
                for item in step.get('items',[]):
                    check(item!='hero' and (folder/(item+'.png')).as_uri() in allowed,'unknown SKU '+item)
                    target=p.locator('img[data-saql-view="'+item+'"]:visible').first
                    target.wait_for(state='visible')
                    target.scroll_into_view_if_needed()
                    target.evaluate('img=>img.decode()')
                    uri=target.evaluate('img=>img.currentSrc')
                    check(uri.split('?')[0]==(folder/(item+'.png')).as_uri(),'wrong render for '+item)
                    check(target.evaluate('i=>i.naturalWidth>0&&i.width>20&&i.height>20'),'bad thumbnail')
                # عارض WebGL2 داخل نافذة المنتج: نفس هندسة C++
                if step.get('stage')=='detail' and not modal_checked:
                    mc=p.locator('#modalScene')
                    mc.wait_for(state='visible')
                    counts=mc.evaluate('c=>window.saqlDraws.get(c)||[]')
                    check(counts[-len(modal_expected):]==modal_expected,'modal draws differ from C++ scene')
                    check(mc.evaluate('c=>c.dataset.saqlBuild')==report['build'],'modal scene build mismatch')
                    check(mc.evaluate('c=>c.getBoundingClientRect().width>20&&c.getBoundingClientRect().height>20'),'modal scene has no size')
                    modal_checked=True
                inspect()
                checked.append(step.get('stage','step'))
            check(modal_checked,'the product 3D viewer never mounted')
            results.append(dict(viewport=[width,height],stages=checked,draws=len(modal_expected),hero='photo'))
            p.close()
        b.close()
    result={'build':report['build'],'triangles':report['triangles'],'checks':results}
    (folder/'browser.json').write_text(json.dumps(result,indent=2),'utf8')
    print('PASS',result)
if __name__=='__main__':verify()
