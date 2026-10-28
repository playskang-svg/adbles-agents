export const PAGE = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<title>애드블스 함대</title>
<style>
:root{--bg:#f6f7f9;--card:#fff;--ink:#16181d;--sub:#5d6470;--line:#e3e6eb;--chip:#eef1f5;--accent:#2457d6;
--ok:#1f9d55;--warn:#c98a00;--bad:#d64545;--idle:#9aa1ab;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#0f1115;--card:#171a20;--ink:#e8eaee;--sub:#9aa3b0;--line:#272b33;--chip:#21252d;--accent:#7aa2ff;color-scheme:dark}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Pretendard","Apple SD Gothic Neo","Noto Sans KR",sans-serif}
a{color:var(--accent);text-decoration:none}
.wrap{max-width:1200px;margin:0 auto;padding:20px 16px 60px}
header{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:12px;margin-bottom:16px}
h1{font-size:22px;margin:0}
.meta{color:var(--sub);font-size:13px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:14px 0}
.stat{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.stat b{display:block;font-size:22px;font-variant-numeric:tabular-nums}
.stat span{color:var(--sub);font-size:12px}
.bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0 18px}
.chip{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:999px;padding:6px 12px;font-size:13px;cursor:pointer}
.chip[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
input[type=search]{flex:1;min-width:160px;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;padding:8px 12px;font:inherit}
button.ghost{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;padding:7px 12px;font:inherit;font-size:13px;cursor:pointer}
section{margin-bottom:26px}
section h2{font-size:16px;margin:0 0 10px;display:flex;gap:8px;align-items:baseline}
section h2 small{color:var(--sub);font-weight:400;font-size:13px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:8px;min-width:0}
.top{display:flex;gap:10px;align-items:center}
.top img{width:28px;height:28px;border-radius:6px;background:var(--chip);flex:none}
.name{font-weight:600;line-height:1.25}
.dom{font-size:13px;color:var(--sub);word-break:break-all}
.dot{width:10px;height:10px;border-radius:50%;background:var(--idle);flex:none;margin-left:auto}
.dot.ok{background:var(--ok)}.dot.warn{background:var(--warn)}.dot.bad{background:var(--bad)}
.ttl{font-size:13px;color:var(--sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nums{display:flex;gap:14px;font-size:13px;color:var(--sub);flex-wrap:wrap}
.nums b{color:var(--ink);font-variant-numeric:tabular-nums}
.tags{display:flex;flex-wrap:wrap;gap:4px}
.tag{background:var(--chip);border-radius:6px;padding:2px 7px;font-size:12px;color:var(--sub)}
.tag.on{color:var(--ink)}
.reader{font-size:13px;color:var(--sub)}
details{font-size:13px}
summary{cursor:pointer;color:var(--accent)}
details ol{margin:6px 0 0;padding-left:18px}
details li{margin:2px 0;word-break:break-all}
details li time{color:var(--sub);margin-left:4px}
.ops{border-top:1px dashed var(--line);padding-top:8px;font-size:13px}
.ops .h{font-weight:600}
.ops .h.정상{color:var(--ok)}.ops .h.주의{color:var(--warn)}.ops .h.정지{color:var(--bad)}
.ops ul{margin:4px 0;padding-left:18px}
.acts{display:flex;gap:8px;margin-top:auto;padding-top:4px}
.acts a,.acts button{font-size:13px}
dialog{border:none;border-radius:16px;padding:0;background:var(--card);color:var(--ink);width:min(440px,94vw);height:min(820px,90vh)}
dialog::backdrop{background:rgba(0,0,0,.5)}
.dh{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line);font-size:13px;gap:8px}
dialog iframe{width:100%;height:calc(100% - 46px);border:0;background:#fff}
footer{color:var(--sub);font-size:12px;margin-top:30px}
</style>
</head>
<body>
<div class="wrap">
<header>
  <div><h1>애드블스 함대</h1><div class="meta" id="meta">불러오는 중…</div></div>
  <div style="display:flex;gap:8px"><button class="ghost" id="refresh">실시간 다시 점검</button><a class="ghost" id="auth" style="display:none"></a></div>
</header>
<div class="stats" id="stats"></div>
<div class="bar" id="bar"><input type="search" id="q" placeholder="사이트·도메인·주제 검색"></div>
<main id="main"></main>
<footer>사이트 목록 원본: adbles-agents/fleet/fleet.json · 실시간 점검은 10분 캐시 · 검색엔진 비노출(noindex)</footer>
</div>
<dialog id="dlg"><div class="dh"><span id="dlgT"></span><span><a id="dlgO" target="_blank" rel="noopener noreferrer">새 탭</a> · <a href="#" id="dlgX">닫기</a></span></div><iframe id="dlgF" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin"></iframe></dialog>
<script>
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ago=iso=>{if(!iso)return"–";const d=(Date.now()-Date.parse(iso))/864e5;if(isNaN(d))return"–";if(d<1)return"오늘";if(d<2)return"어제";return Math.floor(d)+"일 전"};
const fmt=iso=>iso?new Date(iso).toLocaleString("ko-KR",{dateStyle:"short",timeStyle:"short"}):"–";
let S=null,OPS=null,LIVE={},filter="전체",q="";

async function boot(){
  S=await (await fetch("/api/sites")).json();
  if(S.authed){try{OPS=(await (await fetch("/api/ops")).json()).ops}catch{}}
  const a=$("#auth");
  if(S.authed){a.textContent="로그아웃";a.href="/logout";a.style.display=""}
  $("#meta").textContent=S.sites.length+"개 사이트 · 목록 "+fmt(S.builtAt)+(S.rollupAt?" · 운영 롤업 "+fmt(S.rollupAt):"");
  const cl=["전체",...new Set(S.sites.map(s=>s.cluster))];
  $("#bar").insertAdjacentHTML("afterbegin",cl.map(c=>'<button class="chip" data-c="'+esc(c)+'" aria-pressed="'+(c===filter)+'">'+esc(c)+'</button>').join(""));
  $("#bar").addEventListener("click",e=>{const c=e.target.closest(".chip");if(!c)return;filter=c.dataset.c;document.querySelectorAll(".chip").forEach(b=>b.setAttribute("aria-pressed",b===c));render()});
  $("#q").addEventListener("input",e=>{q=e.target.value.trim().toLowerCase();render()});
  $("#refresh").onclick=()=>loadLive(true);
  render();loadLive(false);
}

function loadLive(fresh){
  S.sites.forEach(s=>{LIVE[s.key]=LIVE[s.key]||null;
    fetch("/api/live?site="+s.key+(fresh?"&fresh=1":"")).then(r=>r.json()).then(d=>{LIVE[s.key]=d;render()}).catch(()=>{LIVE[s.key]={error:true};render()})});
}

function state(l){if(!l)return"";if(l.error||!l.home)return"bad";if(!l.home.ok)return"bad";if(l.home.ms>3000||!l.sitemap.count)return"warn";return"ok"}

function card(s){
  const l=LIVE[s.key],st=state(l),o=OPS&&OPS[s.key];
  const p=s.pipeline||{};
  const title=l?.home?.title||"";
  const homeTxt=!l?"점검 중":l.error?"점검 실패":l.home.ok?l.home.ms+"ms":(l.home.status||l.home.error||"응답 없음");
  let h='<div class="card"><div class="top"><img alt="" loading="lazy" src="https://www.google.com/s2/favicons?sz=64&domain='+encodeURIComponent(s.domain)+'">'
   +'<div style="min-width:0"><div class="name">'+esc(s.label)+'</div><div class="dom">'+esc(s.domain)+'</div></div>'
   +'<span class="dot '+st+'" title="홈 '+esc(homeTxt)+'"></span></div>';
  if(title)h+='<div class="ttl" title="'+esc(title)+'">'+esc(title)+'</div>';
  h+='<div class="nums"><span>홈 <b>'+esc(homeTxt)+'</b></span>';
  if(l&&l.sitemap){h+='<span>페이지 <b>'+(l.sitemap.count||0)+'</b></span><span>7일 갱신 <b>'+l.sitemap.week+'</b></span><span>최근 <b>'+ago(l.sitemap.lastmod)+'</b></span>'}
  h+='</div>';
  if(s.reader)h+='<div class="reader">'+esc(s.reader)+'</div>';
  const tags=(s.axes||[]).map(a=>'<span class="tag">'+esc(a)+'</span>');
  tags.push('<span class="tag'+(p.seo?' on':'')+'">SEO '+(p.seo?'●':'○')+'</span>','<span class="tag'+(p.publish?' on':'')+'">발행 '+(p.publish?'●':'○')+'</span>','<span class="tag'+(p.linkfix?' on':'')+'">링크 '+(p.linkfix?'●':'○')+'</span>');
  if(s.engine)tags.push('<span class="tag">주력 '+esc(s.engine)+'</span>');
  h+='<div class="tags">'+tags.join("")+'</div>';
  if(l&&l.sitemap&&l.sitemap.recent&&l.sitemap.recent.length){
    h+='<details><summary>최근 갱신 글 '+l.sitemap.recent.length+'개</summary><ol>'+l.sitemap.recent.map(u=>{let path=u.loc;try{path=decodeURIComponent(new URL(u.loc).pathname)}catch{}return'<li><a href="'+esc(u.loc)+'" target="_blank" rel="noopener noreferrer nofollow">'+esc(path)+'</a><time>'+esc(ago(u.lastmod))+'</time></li>'}).join("")+'</ol></details>';
  } else if(l&&l.sitemap&&l.sitemap.status!==200){h+='<div class="reader">사이트맵 '+esc(l.sitemap.status||"응답 없음")+'</div>'}
  if(o){
    h+='<div class="ops"><span class="h '+esc(o.health||"")+'">'+esc(o.health||"롤업 없음")+'</span> · <a href="https://github.com/'+esc(o.repo)+'" target="_blank" rel="noopener">'+esc(o.repo)+'</a>';
    if(o.blockers.length)h+='<ul>'+o.blockers.map(b=>'<li>'+esc(b)+'</li>').join("")+'</ul>';
    if(o.workflows.length)h+='<div>'+o.workflows.map(w=>esc(w.name.replace(/\\s*\\(.*\\)$/,""))+' '+(w.last==="success"?"✓":w.last==="failure"?"✗":"·")+(w.recentFailures?" (실패 "+w.recentFailures+")":"")).join(" · ")+'</div>';
    h+='</div>';
  }
  h+='<div class="acts"><a href="https://'+esc(s.domain)+'/" target="_blank" rel="noopener noreferrer nofollow">열기</a><a href="#" data-pv="'+esc(s.key)+'">모바일 미리보기</a>'
   +'<a href="https://search.naver.com/search.naver?query=site%3A'+encodeURIComponent(s.domain)+'" target="_blank" rel="noopener noreferrer">네이버 색인</a>'
   +'<a href="https://www.google.com/search?q=site%3A'+encodeURIComponent(s.domain)+'" target="_blank" rel="noopener noreferrer">구글 색인</a></div></div>';
  return h;
}

function render(){
  const list=S.sites.filter(s=>(filter==="전체"||s.cluster===filter)&&(!q||[s.label,s.domain,s.cluster,s.reader,...(s.axes||[])].join(" ").toLowerCase().includes(q)));
  const groups={};list.forEach(s=>(groups[s.cluster]=groups[s.cluster]||[]).push(s));
  $("#main").innerHTML=Object.entries(groups).map(([c,arr])=>{
    const pages=arr.reduce((n,s)=>n+(LIVE[s.key]?.sitemap?.count||0),0);
    return'<section><h2>'+esc(c)+' <small>'+arr.length+'개 사이트 · '+pages+'페이지</small></h2><div class="grid">'+arr.map(card).join("")+'</div></section>'}).join("")||'<p class="meta">조건에 맞는 사이트가 없습니다.</p>';
  const L=S.sites.map(s=>LIVE[s.key]).filter(Boolean),done=L.length;
  const up=L.filter(l=>state(l)==="ok"||state(l)==="warn").length;
  const pages=L.reduce((n,l)=>n+(l.sitemap?.count||0),0),week=L.reduce((n,l)=>n+(l.sitemap?.week||0),0);
  const stop=OPS?Object.values(OPS).filter(o=>o.health==="정지").length:null;
  $("#stats").innerHTML=[["사이트",S.sites.length],["정상 응답",done===S.sites.length?up+"/"+done:up+"/"+done+"…"],["사이트맵 페이지",pages.toLocaleString()],["7일 내 갱신",week]].concat(stop===null?[]:[["롤업 정지",stop]])
    .map(([k,v])=>'<div class="stat"><b>'+esc(v)+'</b><span>'+esc(k)+'</span></div>').join("");
}

document.addEventListener("click",e=>{const a=e.target.closest("[data-pv]");if(!a)return;e.preventDefault();
  const s=S.sites.find(x=>x.key===a.dataset.pv);$("#dlgT").textContent=s.label;$("#dlgO").href="https://"+s.domain+"/";$("#dlgF").src="https://"+s.domain+"/";$("#dlg").showModal()});
$("#dlgX").onclick=e=>{e.preventDefault();$("#dlg").close();$("#dlgF").src="about:blank"};
boot();
</script>
</body>
</html>`;
