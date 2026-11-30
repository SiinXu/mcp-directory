"""Hourly, unattended, deterministic MCP catalog pipeline (no LLM / no AI credits).
State lives in pipeline-state/ (Actions cache). Output goes to out-data/ (pushed to the `data` branch).
Steps: registry (incremental via updated_since, full every 24h) -> GitHub search (top + new) -> GitHub GraphQL
enrichment (new repos first, then oldest) -> OSV vulnerabilities -> scores -> template one-liners in 10 locales."""
import json,os,re,sys,time,hashlib,math,datetime as dt,urllib.request,shutil
sys.path.insert(0,os.path.dirname(__file__))
import registry as REG, github as GH
ST="pipeline-state";OUT="out-data";os.makedirs(ST,exist_ok=True)
NOW=dt.datetime.now(dt.timezone.utc);NOWS=NOW.strftime("%Y-%m-%dT%H:%M:%SZ")
V=json.load(open(os.path.join(os.path.dirname(__file__),"../shared/vocab.json")))
L=V["locales"];CAPS=[(c["id"],c["cat"],re.compile(c["re"]),c["p"]) for c in V["caps"]]
def J(p,d):
    try: return json.load(open(os.path.join(ST,p)))
    except Exception: return d
def W(p,o): json.dump(o,open(os.path.join(ST,p),"w"),ensure_ascii=False)
log=J("runs.json",[]);run={"at":NOWS,"steps":{}}
def step(k,ok,**kw): run["steps"][k]={"ok":ok,**kw};print(k,ok,kw,flush=True)
# ---------- 1. registry ----------
reg=J("registry.json",{});meta=J("meta.json",{})
def compact(s):
    v=s["server"];m=s["_meta"].get("io.modelcontextprotocol.registry/official",{})
    pk=[{"t":p.get("registryType"),"id":p.get("identifier"),"v":p.get("version"),"tr":(p.get("transport") or {}).get("type"),
         "sec":any(e.get("isSecret") for e in p.get("environmentVariables") or []),
         "env":[e.get("name") for e in (p.get("environmentVariables") or [])][:8]} for p in v.get("packages") or []]
    rm=[{"t":r.get("type"),"u":r.get("url"),"sec":any(h.get("isSecret") for h in r.get("headers") or [])} for r in v.get("remotes") or []]
    return {"n":v.get("name"),"ti":v.get("title"),"d":v.get("description"),"v":v.get("version"),"w":v.get("websiteUrl"),
            "r":(v.get("repository") or {}).get("url"),"sf":(v.get("repository") or {}).get("subfolder"),"pk":pk,"rm":rm,
            "st":m.get("status"),"pub":m.get("publishedAt"),"up":m.get("updatedAt")}
try:
    full=not reg or (NOW-dt.datetime.fromisoformat(meta.get("reg_full","2000-01-01T00:00:00+00:00"))).total_seconds()>86400
    since=None if full else meta.get("reg_since")
    raw=REG.crawl(since)
    if full: reg={}
    for k,s in raw.items(): reg[k]=compact(s)
    meta["reg_since"]=(NOW-dt.timedelta(minutes=10)).strftime("%Y-%m-%dT%H:%M:%SZ")
    if full: meta["reg_full"]=NOW.isoformat()
    meta["reg_ok"]=NOWS;W("registry.json",reg);step("registry",True,full=full,changed=len(raw),total=len(reg))
except SystemExit as e:
    step("registry",False,err=str(e),total=len(reg))
# ---------- 2. GitHub search + reference ----------
srch=J("gh_search.json",{"all":[],"new":[]});ref=J("reference.json",[])
try:
    if (NOW-dt.datetime.fromisoformat(meta.get("search_at","2000-01-01T00:00:00+00:00"))).total_seconds()>5.5*3600 or "--search" in sys.argv:
        a,new=GH.search();
        if a: srch={"all":a,"new":new};meta["search_at"]=NOW.isoformat();W("gh_search.json",srch)
        r2=GH.reference()
        if r2: ref=r2;W("reference.json",ref)
        step("github_search",bool(a),repos=len(a),new=len(new),reference=len(ref))
    else:
        nw=GH.search_q("topic:mcp-server created:>="+str((NOW-dt.timedelta(days=3)).date()),"updated",2)
        srch["new"]=list(dict.fromkeys(nw+srch.get("new",[])))[:500];srch["all"]=sorted(set(srch["all"])|set(nw));W("gh_search.json",srch)
        step("github_search",True,incremental=True,new=len(nw))
except Exception as e: step("github_search",False,err=str(e)[:200])
W("meta.json",meta)
# ---------- 3. enrichment ----------
def repo_of(u):
    m=re.match(r"https?://(?:www\.)?github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)",u or "")
    if not m: return None
    r=m.group(2).removesuffix(".git")
    return (m.group(1)+"/"+r).lower() if r not in ("",".","..") else None
ghd=J("gh.json",{})
want=list(dict.fromkeys([x.lower() for x in srch["all"]]+[repo_of(x["url"]) for x in ref if repo_of(x["url"])]+[repo_of(s["r"]) for s in reg.values() if repo_of(s.get("r"))]))
BUDGET=int(os.environ.get("ENRICH_BUDGET","3000"))
missing=[r for r in want if r not in ghd]
stale=sorted([r for r in want if r in ghd],key=lambda r:("1" if ghd[r].get("_v",0)>=2 or ghd[r].get("_missing") else "0")+ghd[r].get("_at",""))  # records without v2 fields first
todo=(missing+stale)[:BUDGET]
try:
    got=GH.enrich(todo)
    for r in todo:
        if r in got: got[r]["_at"]=NOWS;got[r]["_v"]=2;ghd[r]=got[r]
        else: ghd[r]={"_at":NOWS,"_missing":True}
    W("gh.json",ghd);step("github_enrich",True,fetched=len(got),asked=len(todo),known=len(ghd),wanted=len(want))
except Exception as e: step("github_enrich",False,err=str(e)[:200])
# stars history (for 7-day trend)
hist=J("stars_hist.json",{});day=str(NOW.date())
for r,g in ghd.items():
    if g.get("stargazerCount") is not None:
        h=hist.setdefault(r,{});h[day]=g["stargazerCount"]
        for k in [k for k in h if k<str((NOW-dt.timedelta(days=35)).date())]: del h[k]
W("stars_hist.json",hist)
# ---------- 4. merge ----------
def days(s):
    if not s: return None
    try: return (NOW-dt.datetime.fromisoformat(s.replace("Z","+00:00"))).total_seconds()/86400
    except Exception: return None
HAN=re.compile(r"[\u3400-\u9fff\uf900-\ufaff]")
items={}
def key_for(repo,regname): return repo or ("reg:"+regname)
by_repo={}
for s in reg.values():
    if s.get("st")=="deleted": continue
    rp=repo_of(s.get("r"))
    k=key_for(rp,s["n"])
    if rp and s.get("sf"): k=rp+"/"+s["sf"].strip("/").lower()   # monorepo sub-servers stay separate
    o=by_repo.get(k)
    if not o or (s.get("up") or "")>(o["reg"].get("up") or ""): by_repo[k]={"repo":rp,"reg":s}
refset={}
for x in ref:
    rp=repo_of(x["url"]);sub=re.search(r"/tree/main/(src/[^/]+)",x["url"])
    k=(rp+"/"+sub.group(1).lower()) if sub else rp
    refset[k]=x
    if k not in by_repo: by_repo[k]={"repo":rp,"reg":None}
    by_repo[k]["ref"]=x
for r in srch["all"]:
    r=r.lower()
    if not any(v["repo"]==r for v in ()) and r not in by_repo: by_repo[r]={"repo":r,"reg":None}
# a repo that only appears via search but also has registry sub-entries: keep search one only if no registry entry uses it
reg_repos={v["repo"] for v in by_repo.values() if v.get("reg") and v["repo"]}
newset={r.lower() for r in srch.get("new",[])}
# ---------- 5. OSV ----------
osv=J("osv.json",{})
def osv_check(pkgs):
    q=[];keys=[]
    for t,i,v in pkgs:
        eco={"npm":"npm","pypi":"PyPI","cargo":"crates.io","nuget":"NuGet"}.get(t)
        if not eco or not i or not v: continue
        k=f"{eco}:{i}@{v}"
        if k in osv and (days(osv[k]["at"]) or 99)<1: continue
        q.append({"package":{"name":i,"ecosystem":eco},"version":v});keys.append(k)
    for a in range(0,len(q),500):
        body=json.dumps({"queries":q[a:a+500]}).encode()
        try:
            res=json.load(urllib.request.urlopen(urllib.request.Request("https://api.osv.dev/v1/querybatch",data=body,headers={"content-type":"application/json"}),timeout=60))
            for k,rr in zip(keys[a:a+500],res["results"]): osv[k]={"n":len(rr.get("vulns") or []),"ids":[v["id"] for v in (rr.get("vulns") or [])][:5],"at":NOWS}
        except Exception as e: print("osv fail",e);return False
    return True
# ---------- 6. score ----------
OSI={"MIT","Apache-2.0","BSD-3-Clause","BSD-2-Clause","ISC","MPL-2.0","GPL-3.0","GPL-2.0","AGPL-3.0","LGPL-3.0","LGPL-2.1","Unlicense","0BSD","EPL-2.0","CC0-1.0","BSL-1.0","Zlib","Artistic-2.0","EUPL-1.2","MIT-0","BlueOak-1.0.0","GPL-3.0-only","GPL-3.0-or-later","AGPL-3.0-only","AGPL-3.0-or-later"}
def rec(d,steps):
    if d is None: return 0
    for lim,p in steps:
        if d<=lim: return p
    return 0
def slug(s): return re.sub(r"-+","-",re.sub(r"[^a-z0-9]+","-",s.lower())).strip("-")[:80]
def ascii_name(s,fb):
    return s if s and not HAN.search(s) else fb
def build(k,v):
    s=v.get("reg");rp=v.get("repo");g=ghd.get(rp) if rp else None
    if g and g.get("_missing"): g=None
    x=v.get("ref")
    name=(s and (s.get("ti") or s["n"].split("/")[-1])) or (x and x["name"]) or (rp.split("/")[1] if rp else k)
    desc=(s and s.get("d")) or (x and x.get("desc")) or (g and g.get("description")) or ""
    owner=(g and g["owner"]["login"]) or (rp.split("/")[0] if rp else None) or s["n"].split("/")[0]
    topics=[n["topic"]["name"] for n in ((g or {}).get("repositoryTopics") or {}).get("nodes",[])]
    text=" ".join([name,desc," ".join(topics)]).lower()
    hits=[]
    for cid,cat,rx,p in CAPS:
        m=rx.findall(text)
        if m:
            w=len(m)+(3 if rx.search(name.lower()) else 0)
            hits.append((w,cid,cat))
    hits.sort(key=lambda t:-t[0]);caps=[h[1] for h in hits[:3]]
    catw={}
    for w,cid,cat in hits: catw[cat]=catw.get(cat,0)+w
    cat=max(catw,key=catw.get) if catw else "other"
    pk=(s or {}).get("pk") or [];rm=(s or {}).get("rm") or []
    transports=sorted({p.get("tr") for p in pk if p.get("tr")}|{r.get("t") for r in rm if r.get("t")})
    # --- use / purpose clarity (method v2)
    use=[0,15,25,30][min(len(caps),3)]
    use+=min(20,round(len(desc)/8))                      # 160+ characters of description = 20
    use+=15 if (pk or rm) else 0                         # installable package or hosted endpoint
    use+=10 if s else 0                                  # published to the official registry (structured metadata)
    use+=min(10,round(2.5*len(topics)))                  # GitHub topics (4+ = 10)
    hp=(s or {}).get("w") or (g or {}).get("homepageUrl")
    use+=5 if hp and "github.com" not in hp else 0       # own homepage / docs site
    use+=10 if ((s or {}).get("ti") or x) else 0         # human title or reference listing
    use=min(100,use)
    # --- maintenance
    sig={}
    if g:
        pd=days(g.get("pushedAt"));c90=((g.get("defaultBranchRef") or {}).get("target") or {}).get("history",{}).get("totalCount",0)
        rel=days((g.get("latestRelease") or {}).get("publishedAt"));oi=g["openIssues"]["totalCount"];ci=g["closedIssues"]["totalCount"]
        st=g["stargazerCount"]
        a1=rec(pd,[(3,30),(14,24),(30,18),(90,10),(180,5)])
        a2=round(20*math.log10(min(c90,20)+1)/math.log10(21))  # 20+ commits in 90 days = 20 (method .3)
        a3=rec(rel,[(14,15),(60,10),(180,5)])
        a4=round(15*ci/(oi+ci)) if oi+ci>=20 else 5        # needs 20+ issues to count as evidence
        a5=round(min(20,20*math.log10(st+1)/5))            # 100,000 stars = 20
        act=a1+a2+a3+a4+a5;act_lim=False
        sig.update(pushed=g.get("pushedAt"),commits90=c90,release=(g.get("latestRelease") or {}).get("publishedAt"),open_issues=oi,closed_issues=ci,stars=st,forks=g.get("forkCount"))
        h=hist.get(rp,{});old=[d for d in sorted(h) if d<=str((NOW-dt.timedelta(days=7)).date())]
        sig["stars_7d"]=(st-h[old[-1]]) if old else None
        sig["stars_first"]=min(h) if h else None
    else:
        act=round(rec(days((s or {}).get("up")),[(3,30),(14,24),(30,18),(90,10),(180,5)])/30*40);act_lim=True
    # --- security: only observable signals; ceiling scales with how many points were observable
    earned=possible=0;sec_sig={}
    def add(k,e,m,val):
        nonlocal earned,possible;earned+=e;possible+=m;sec_sig[k]=val
    if g:
        lic=(g.get("licenseInfo") or {}).get("spdxId")
        add("license",10 if lic in OSI else 4 if lic else 0,10,lic or None)
        add("archived",0 if g.get("isArchived") else 5,5,bool(g.get("isArchived")))
        add("security_policy",15 if g.get("isSecurityPolicyEnabled") else 0,15,bool(g.get("isSecurityPolicyEnabled")))
        lk=[n for n,f in zip(["package-lock.json","pnpm-lock.yaml","yarn.lock","uv.lock","poetry.lock","Cargo.lock","go.sum","bun.lockb"],["l1","l2","l3","l4","l5","l6","l7","l8"]) if g.get(f)]
        add("lockfile",10 if lk else 0,10,lk[:2])
        if g.get("_v",0)>=2:
            bot=("dependabot" if (g.get("dp1") or g.get("dp2")) else None) or ("renovate" if (g.get("rn1") or g.get("rn2") or g.get("rn3")) else None)
            add("dep_updates",15 if bot else 0,15,bot)
            wfs=[e["name"].lower() for e in ((g.get("wf") or {}).get("entries") or [])]
            scan=[w for w in wfs if re.search(r"codeql|scorecard|semgrep|trivy|snyk|gitleaks|trufflehog|osv|security|audit|dependency-review|zizmor|bandit|gosec",w)]
            add("security_scan",10 if scan else 0,10,scan[:3])
    if s:
        nsp=s["n"].split("/")[0]
        ver="github" if nsp.startswith("io.github.") else "domain"
        add("publisher",10 if ver=="domain" else 6,10,ver)
        add("registry_status",5 if s.get("st")=="active" else 0,5,s.get("st"))
    else:
        add("publisher",0,10,"none")
    if x and rp and rp.startswith("modelcontextprotocol/"): sec_sig["official_reference"]=True
    vul=None
    for p in pk:
        eco={"npm":"npm","pypi":"PyPI","cargo":"crates.io","nuget":"NuGet"}.get(p.get("t"))
        kk=f"{eco}:{p.get('id')}@{p.get('v')}"
        if kk in osv: vul=(vul or 0)+osv[kk]["n"];sec_sig.setdefault("osv_ids",[]).extend(osv[kk]["ids"])
    if vul is not None: add("known_vulns",0 if vul else 20,20,vul)
    sec=round(100*earned/possible*min(1,possible/90)) if possible else 0
    needs=any(p.get("sec") for p in pk) or any(r.get("sec") for r in rm)
    total=round(.3*use+.35*act+.35*sec)
    # --- one-liner (templates only)
    rid=slug(k.replace("reg:","").replace("/","-"))
    nm_ascii=ascii_name(name,(rp.split("/")[1] if rp else s["n"].split("/")[-1]))
    ol={}
    for lo in L:
        t=V["t"]
        if caps:
            ph=[next(c for c in V["caps"] if c["id"]==cid)["p"][lo] for cid in caps]
            j=ph[0] if len(ph)==1 else t["sep"][lo].join(ph[:-1])+t["and"][lo]+ph[-1]
            first=t["lead"][lo].replace("{caps}",j)
        else:
            first=t["fallback"][lo].replace("{name}",name if lo in("zh-cn","zh-tw") else nm_ascii)
        kind=("remote" if rm else None) or next((p["t"] for p in pk if p.get("t") in("npm","pypi","oci","mcpb","nuget","cargo")),None) or ("source" if rp else None)
        ol[lo]=first+((" "+t["run_"+kind][lo]) if kind and lo not in("zh-cn","zh-tw","ja") else (t["run_"+kind][lo] if kind else ""))
    # install snippet derived from registry package metadata
    inst=None
    for p in pk:
        if p.get("t")=="npm": inst={"command":"npx","args":["-y",f"{p['id']}@{p['v']}" if p.get('v') else p['id']]};break
        if p.get("t")=="pypi": inst={"command":"uvx","args":[f"{p['id']}=={p['v']}" if p.get('v') else p['id']]};break
        if p.get("t")=="oci": inst={"command":"docker","args":["run","-i","--rm",p['id']]};break
    if not inst and rm: inst={"type":rm[0]["t"],"url":rm[0]["u"]}
    srcs=[]
    if s: srcs.append({"k":"registry","u":"https://registry.modelcontextprotocol.io/v0/servers/"+urllib.request.quote(s["n"],safe="")+"/versions/latest"})
    if x: srcs.append({"k":"reference","u":"https://github.com/modelcontextprotocol/servers#reference-servers"})
    if rp and rp in {r.lower() for r in srch["all"]}: srcs.append({"k":"github_topic","u":"https://github.com/topics/mcp-server"})
    repo_url=(g and g["url"]) or (s and s.get("r")) or (x and x["url"]) or (f"https://github.com/{rp}" if rp else None)
    if x: repo_url=x["url"]
    elif s and s.get("sf") and g: repo_url=g["url"]+"/tree/HEAD/"+s["sf"].strip("/")
    fs=min([d for d in [(s or {}).get("pub"),(g or {}).get("createdAt")] if d] or [NOWS])
    return {"id":rid,"name":name,"name_ascii":nm_ascii,"reg":(s or {}).get("n"),"author":owner,"author_url":(f"https://github.com/{owner}" if g or rp else None),
        "repo":repo_url,"home":(s or {}).get("w") or (g or {}).get("homepageUrl") or None,"desc":desc[:600],"desc_han":bool(HAN.search(desc)),"name_han":bool(HAN.search(name)),
        "cat":cat,"caps":caps,"lang":((g or {}).get("primaryLanguage") or {}).get("name"),"transport":transports,
        "pkgs":[{"t":p["t"],"id":p["id"],"v":p.get("v")} for p in pk][:4],"remote":(rm[0]["u"] if rm else None),"install":inst,"needs_secret":needs,
        "env":sorted({e for p in pk for e in (p.get("env") or [])})[:8],
        "version":(s or {}).get("v"),"published":(s or {}).get("pub"),"updated":(g or {}).get("pushedAt") or (s or {}).get("up"),"first_seen":fs,
        "is_new":(days(fs) or 99)<=3 or (rp in newset),"stars":(g or {}).get("stargazerCount"),
        "score":{"use":use,"act":act,"sec":sec,"total":total,"act_limited":act_lim,"sec_signals":len(sec_sig),"sec_earned":earned,"sec_possible":possible},
        "signals":{**sig,**sec_sig,"topics":topics[:8]},"ol":ol,"src":srcs,"archived":bool((g or {}).get("isArchived")),"deprecated":(s or {}).get("st")=="deprecated"}
cands=[]
for k,v in by_repo.items():
    if v["reg"] is None and v.get("ref") is None and v["repo"] in reg_repos: continue
    if v["reg"] is None and v.get("ref") is None and not (ghd.get(v["repo"]) and not ghd[v["repo"]].get("_missing")): continue
    cands.append((k,v))
# OSV only for packages of candidates likely to be listed (cheap anyway: batch)
pk_all=[(p["t"],p["id"],p.get("v")) for k,v in cands if v.get("reg") for p in v["reg"].get("pk") or []]
ok_osv=osv_check(pk_all);W("osv.json",osv);step("osv",ok_osv,packages=len(pk_all))
built=[build(k,v) for k,v in cands]
seen=set()
for b in built:
    i=b["id"];n=2
    while b["id"] in seen: b["id"]=f"{i}-{n}";n+=1
    seen.add(b["id"])
built.sort(key=lambda b:(-b["score"]["total"],-(b["stars"] or 0)))
for i,b in enumerate(built): b["rank"]=i+1
LIST_N=int(os.environ.get("LIST_N","3000"))
listed=[b for b in built[:LIST_N]]
ids={b["id"] for b in listed}
newest=sorted([b for b in built if b["is_new"] and b["id"] not in ids],key=lambda b:b["first_seen"],reverse=True)[:400]
listed+=newest
# ---------- 7. output ----------
shutil.rmtree(OUT,ignore_errors=True);os.makedirs(OUT+"/shards")
SH=200;shards=[]
for a in range(0,len(listed),SH):
    part=listed[a:a+SH];s=json.dumps(part,ensure_ascii=False,separators=(",",":"))
    fn=f"shards/{a//SH:03d}.json";open(f"{OUT}/{fn}","w").write(s);shards.append({"f":fn,"n":len(part),"h":hashlib.sha1(s.encode()).hexdigest()[:12]})
cc={}
for b in listed: cc[b["cat"]]=cc.get(b["cat"],0)+1
run["counts"]={"registry_entries":len(reg),"github_topic_repos":len(srch["all"]),"reference":len(ref),"enriched_repos":sum(1 for g in ghd.values() if not g.get("_missing")),"candidates":len(built),"listed":len(listed),"new":sum(1 for b in listed if b["is_new"])}
log=([run]+log)[:72];W("runs.json",log)
man={"generated_at":NOWS,"method_version":"2026-11-30.3","counts":run["counts"],"cats":cc,"shards":shards,
     "sources":{"registry":{"url":"https://registry.modelcontextprotocol.io/v0/servers","ok_at":meta.get("reg_ok")},
                "github":{"url":"https://github.com/topics/mcp-server","ok_at":meta.get("search_at")},
                "reference":{"url":"https://github.com/modelcontextprotocol/servers"},"osv":{"url":"https://osv.dev"}},
     "runs":[{"at":r["at"],"steps":{k:v.get("ok") for k,v in r["steps"].items()},"counts":r.get("counts")} for r in log[:24]]}
json.dump(man,open(f"{OUT}/manifest.json","w"),ensure_ascii=False,separators=(",",":"))
print("done",run["counts"])
