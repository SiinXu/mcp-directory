"""GitHub side of the crawl. Uses the `gh` CLI (GH_TOKEN / GITHUB_TOKEN in Actions, the logged-in user locally).
- search(): topic:mcp-server repos (top by stars, recently updated, newly created)
- reference(): servers listed in github.com/modelcontextprotocol/servers README
- enrich(repos): GraphQL batch of real repo signals used by the scores."""
import json,subprocess,sys,time,re,datetime as dt
def gh(args,inp=None,tries=4):
    for i in range(tries):
        p=subprocess.run(["gh","api"]+args,input=inp,capture_output=True,text=True)
        if p.returncode==0: return json.loads(p.stdout or "null")
        if p.stdout.strip().startswith("{") and '"data"' in p.stdout: return json.loads(p.stdout)  # GraphQL partial errors (missing repos)
        if "Could not resolve" in p.stderr or "Not Found" in p.stderr: return None
        print("gh retry",i,p.stderr[:300],file=sys.stderr,flush=True);time.sleep(10*(i+1))
    return None
def search_q(q,sort,pages=10):
    out=[]
    for page in range(1,pages+1):
        d=gh(["-X","GET","search/repositories","-f","q="+q,"-f","sort="+sort,"-f","order=desc","-f","per_page=100","-f",f"page={page}"])
        if not d: break
        out+= [i["full_name"] for i in d.get("items",[])]
        if len(d.get("items",[]))<100: break
        time.sleep(2.2)
    return out
def search():
    today=dt.date.today()
    s=set()
    s.update(search_q("topic:mcp-server","stars",10))
    s.update(search_q("topic:mcp-server pushed:>="+str(today-dt.timedelta(days=14)),"stars",5))
    new=search_q("topic:mcp-server created:>="+str(today-dt.timedelta(days=3)),"updated",5)
    s.update(new)
    return sorted(s),new
def reference():
    p=subprocess.run(["gh","api","repos/modelcontextprotocol/servers/readme","-H","Accept: application/vnd.github.raw"],capture_output=True,text=True)
    md=p.stdout
    ref=[];sec=None
    for line in md.splitlines():
        h=re.match(r"^#{2,4}\s+(.*)",line)
        if h: sec=re.sub(r"[^\w\s&-]","",h.group(1)).strip()
        m=re.match(r"^\s*[-*]\s+(?:<img[^>]*>\s*)?\*\*\[([^\]]+)\]\((https?://github\.com/[^)\s#]+|src/[^)\s]+)\)\*\*\s*[-–:]?\s*(.*)",line)
        if m:
            name,url,desc=m.groups()
            if url.startswith("src/"): url="https://github.com/modelcontextprotocol/servers/tree/main/"+url
            ref.append({"name":name,"url":url,"desc":re.sub(r"<[^>]+>","",desc).strip(),"section":sec})
    return ref
FIELDS="""nameWithOwner url description homepageUrl stargazerCount forkCount pushedAt createdAt isArchived isFork isDisabled
primaryLanguage{name} licenseInfo{spdxId name} owner{__typename login} latestRelease{publishedAt tagName}
repositoryTopics(first:12){nodes{topic{name}}} openIssues:issues(states:OPEN){totalCount} closedIssues:issues(states:CLOSED){totalCount}
isSecurityPolicyEnabled
defaultBranchRef{target{... on Commit{committedDate history(since:"SINCE"){totalCount}}}}
l1:object(expression:"HEAD:package-lock.json"){id} l2:object(expression:"HEAD:pnpm-lock.yaml"){id} l3:object(expression:"HEAD:yarn.lock"){id}
l4:object(expression:"HEAD:uv.lock"){id} l5:object(expression:"HEAD:poetry.lock"){id} l6:object(expression:"HEAD:Cargo.lock"){id} l7:object(expression:"HEAD:go.sum"){id} l8:object(expression:"HEAD:bun.lockb"){id}
dp1:object(expression:"HEAD:.github/dependabot.yml"){id} dp2:object(expression:"HEAD:.github/dependabot.yaml"){id} rn1:object(expression:"HEAD:renovate.json"){id} rn2:object(expression:"HEAD:.github/renovate.json"){id} rn3:object(expression:"HEAD:renovate.json5"){id}
wf:object(expression:"HEAD:.github/workflows"){... on Tree{entries{name}}}"""
def enrich(repos,chunk=20):
    since=(dt.datetime.utcnow()-dt.timedelta(days=90)).strftime("%Y-%m-%dT00:00:00Z")
    f=FIELDS.replace("SINCE",since);out={}
    repos=list(dict.fromkeys(repos))
    for i in range(0,len(repos),chunk):
        part=repos[i:i+chunk];q=[]
        for j,r in enumerate(part):
            o,n=r.split("/",1)
            q.append(f'r{j}:repository(owner:{json.dumps(o)},name:{json.dumps(n)}){{{f}}}')
        d=gh(["graphql","-f","query={"+" ".join(q)+" rateLimit{remaining}}"])
        if d is None:
            # a single bad name can fail the batch on some errors: fall back one by one
            for r in part:
                o,n=r.split("/",1)
                x=gh(["graphql","-f",f'query={{r0:repository(owner:{json.dumps(o)},name:{json.dumps(n)}){{{f}}}}}'],tries=1)
                if x and x.get("data",{}).get("r0"): out[r.lower()]=x["data"]["r0"]
            continue
        for j,r in enumerate(part):
            v=(d.get("data") or {}).get(f"r{j}")
            if v: out[r.lower()]=v
        if (i//chunk)%10==0: print("enrich",i+len(part),"/",len(repos),"rl",(d.get("data") or {}).get("rateLimit"),flush=True)
    return out
