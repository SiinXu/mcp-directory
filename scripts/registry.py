"""Crawl the official MCP Registry (registry.modelcontextprotocol.io), latest version of every server.
Full crawl, or incremental with --since ISO (uses the API's updated_since)."""
import json,urllib.request,urllib.parse,time,sys,os
BASE="https://registry.modelcontextprotocol.io/v0/servers"
def get(u,tries=6):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"mcp-directory-crawler (+https://github.com/SiinXu/mcp-directory)"}),timeout=60) as r: return json.load(r)
        except Exception as e:
            print("retry",i,e,file=sys.stderr,flush=True);time.sleep(3*(i+1))
    raise SystemExit("registry unreachable")
def crawl(since=None,out=None):
    cur=None;res={}
    while True:
        q={"limit":"100","version":"latest"}
        if since:q["updated_since"]=since
        if cur:q["cursor"]=cur
        d=get(BASE+"?"+urllib.parse.urlencode(q))
        for s in d.get("servers",[]):
            res[s["server"]["name"]]=s
        cur=d.get("metadata",{}).get("nextCursor")
        if len(res)%2000<100:print("registry",len(res),flush=True)
        if not cur or not d.get("servers"):break
    return res
if __name__=="__main__":
    since=sys.argv[sys.argv.index("--since")+1] if "--since" in sys.argv else None
    out=sys.argv[-1] if sys.argv[-1].endswith(".json") else "pipeline-state/registry.json"
    r=crawl(since)
    old=json.load(open(out)) if since and os.path.exists(out) else {}
    old.update(r);json.dump(old,open(out,"w"));print("registry total",len(old))
