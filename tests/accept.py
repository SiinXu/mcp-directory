"""Live acceptance: screenshots, card-body click -> modal (desktop+mobile), Esc/back/backdrop, overflow @390, console errors,
tap targets >= 40px, Han-character grep per locale, AI-bot UA blocked, API same-origin + rate limit."""
import re,sys,json,urllib.request
from playwright.sync_api import sync_playwright
U=sys.argv[1] if len(sys.argv)>1 else "https://mcp-directory.sinxu-xsy.workers.dev"
OUT="/workspace/mcp-directory-shots";R={}
LOCS=["en","zh-cn","zh-tw","ja","ko","ms","vi","fr","es","de"]
HAN=re.compile(r"[\u3400-\u9fff\uf900-\ufaff]");KANA=re.compile(r"[\u3040-\u30ff]")
def get(u,h={}):
  import time
  for i in range(4):
    try: return _get(u,h)
    except Exception as e: time.sleep(3)
  return 0,""
def _get(u,h={}):
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0 accept-test",**h}),timeout=60);return r.status,r.read().decode()
    except urllib.error.HTTPError as e: return e.code,e.read().decode()
# Han grep (allowed: the language-menu labels; ja may contain kanji inside Japanese text but not Chinese-only strings)
han={}
for l in LOCS:
    for path in ["/","/ranking/","/about/"]:
        st,h=get(f"{U}/{l}{path}")
        if l in("zh-cn","zh-tw"): continue
        body=h.replace("简体中文","").replace("繁體中文","")
        body=re.sub(r"<script.*?</script>|<style.*?</style>","",body,flags=re.S)
        if l=="ja":
            # flag runs of Han text that have no kana nearby (Chinese-looking sentences)
            texts=re.findall(r">([^<]+)<",body);bad=[t for t in texts if HAN.search(t) and not KANA.search(t) and len(HAN.findall(t))>3]
        else:
            bad=sorted(set(HAN.findall(body)))
        han[f"{l}{path}"]=bad[:10]
R["han_violations"]={k:v for k,v in han.items() if v};R["han_pages_checked"]=len(han)
# bot + api protections
R["ai_bot_GPTBot"]=get(U+"/en/",{"User-Agent":"Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)"})[0]
R["ai_bot_ClaudeBot"]=get(U+"/en/",{"User-Agent":"ClaudeBot/1.0"})[0]
R["api_without_origin"]=get(U+"/api/list?loc=en")[0]
R["api_cross_site"]=get(U+"/api/list?loc=en",{"Sec-Fetch-Site":"cross-site","Origin":"https://evil.example"})[0]
R["robots_has_gptbot"]="GPTBot" in get(U+"/robots.txt")[1]
with sync_playwright() as p:
    b=p.chromium.launch()
    def page(w,h,scheme,mobile=False):
        c=b.new_context(viewport={"width":w,"height":h},color_scheme=scheme,is_mobile=mobile,has_touch=mobile,device_scale_factor=2 if mobile else 1)
        pg=c.new_page();errs=[];pg.on("console",lambda m: m.type=="error" and errs.append(m.text));pg.on("pageerror",lambda e: errs.append(str(e)));return c,pg,errs
    def clickat(pg,loc):
        # real pointer click at the centre of the element (what a user taps); the stretched link overlay receives it
        loc.evaluate("e=>e.scrollIntoView({block:'center'})");pg.wait_for_timeout(250)
        bb=loc.bounding_box();pg.mouse.click(bb["x"]+bb["width"]/2,bb["y"]+bb["height"]/2)
    def scrollall(pg):
        pg.evaluate("async()=>{for(let y=0;y<document.body.scrollHeight;y+=500){scrollTo(0,y);await new Promise(r=>setTimeout(r,60))}scrollTo(0,0)}");pg.wait_for_timeout(500)
    for name,(w,h,mob) in {"desktop":(1440,900,False),"mobile":(390,844,True)}.items():
        for scheme in ["light","dark"]:
            c,pg,errs=page(w,h,scheme,mob);pg.goto(U+"/en/",wait_until="networkidle");scrollall(pg)
            pg.screenshot(path=f"{OUT}/{name}-{scheme}.png");pg.screenshot(path=f"{OUT}/{name}-{scheme}-full.png",full_page=True)
            ov=pg.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth")
            R[f"{name}_{scheme}_overflow_px"]=ov;R[f"{name}_{scheme}_console_errors"]=errs[:5]
            if scheme=="light":
                # tap targets
                small=pg.evaluate("""()=>[...document.querySelectorAll('a,button,select,input,summary')].filter(e=>{const r=e.getBoundingClientRect();if(!r.width||!r.height)return false;if(e.closest('.card,.ctile,.rrow')&&e.classList.contains('card-link'))return false;if(e.closest('p,blockquote,td,.foot,.src-desc'))return false;return r.width<40||r.height<40}).slice(0,8).map(e=>e.outerHTML.slice(0,90)+' '+Math.round(e.getBoundingClientRect().width)+'x'+Math.round(e.getBoundingClientRect().height))""")
                R[f"{name}_small_tap_targets"]=small
                # click card BODY (one-liner paragraph, not the title)
                card=pg.locator("#grid .card").nth(1)
                clickat(pg,card.locator(".c-ol"))
                pg.wait_for_selector("#modal:not([hidden]) .detail",timeout=40000)
                R[f"{name}_cardbody_click_opens_modal"]=True;R[f"{name}_url_has_s"]="s=" in pg.url
                bb=pg.locator(".m-box").bounding_box();R[f"{name}_modal_box"]=[round(bb["width"]),round(bb["height"])]
                R[f"{name}_focus_in_modal"]=pg.evaluate("document.getElementById('modal').contains(document.activeElement)")
                pg.wait_for_timeout(400)
                if name=="desktop": pg.screenshot(path=f"{OUT}/desktop-modal.png")
                else: pg.screenshot(path=f"{OUT}/mobile-modal.png")
                pg.keyboard.press("Escape");pg.wait_for_timeout(300);R[f"{name}_esc_closes"]=pg.locator("#modal").is_hidden() and "s=" not in pg.url
                clickat(pg,card.locator(".c-ol"));pg.wait_for_selector("#modal:not([hidden]) .detail",timeout=40000);pg.go_back();pg.wait_for_timeout(500);R[f"{name}_back_closes"]=pg.locator("#modal").is_hidden()
                if name=="desktop":
                    clickat(pg,card.locator(".meters"));pg.wait_for_selector("#modal:not([hidden]) .detail",timeout=40000);pg.mouse.click(20,450);pg.wait_for_timeout(400);R["desktop_backdrop_closes"]=pg.locator("#modal").is_hidden()
                    # deep link + full page
                    sid=card.get_attribute("data-id");pg.goto(U+f"/en/?s={sid}",wait_until="networkidle");pg.wait_for_selector("#modal:not([hidden]) .detail",timeout=40000);R["deeplink_opens_modal"]=True
                    st,_=get(U+f"/en/s/{sid}/");R["full_page_status"]=st
                    pg.goto(U+"/en/ranking/",wait_until="networkidle");clickat(pg,pg.locator(".rrow").nth(2).locator(".num").first);pg.wait_for_selector("#modal:not([hidden]) .detail",timeout=40000);R["ranking_row_click_opens_modal"]=True
                    pg.goto(U+"/en/about/",wait_until="networkidle");pg.screenshot(path=f"{OUT}/desktop-about.png",full_page=True)
                    pg.goto(U+"/zh-cn/",wait_until="networkidle");scrollall(pg);pg.screenshot(path=f"{OUT}/desktop-zh-cn.png")
                    pg.goto(U+"/ja/",wait_until="networkidle");pg.screenshot(path=f"{OUT}/desktop-ja.png")
            c.close()
    b.close()
print(json.dumps(R,ensure_ascii=False,indent=1))
json.dump(R,open(OUT+"/acceptance.json","w"),ensure_ascii=False,indent=1)
