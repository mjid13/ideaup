/**
 * MCP App view for the founder coach (FEATURE_MCP_APPS=1). Clients that render
 * MCP Apps show the four official forms' progress and the open review issues
 * inline; every other client keeps the plain JSON result.
 */
import type { McpServer } from "@modelcontextprotocol/server";

export const COACH_APP_URI = "ui://ideaup/coach-progress.html";
export const MCP_APP_MIME = "text/html;profile=mcp-app";

export function mcpAppsEnabled(): boolean {
  return process.env.FEATURE_MCP_APPS === "1";
}

/** Tool `_meta` that links a result to the view, only when the flag is on. */
export function coachAppMeta(): Record<string, unknown> | undefined {
  return mcpAppsEnabled() ? { ui: { resourceUri: COACH_APP_URI } } : undefined;
}

/**
 * Self-contained: no external scripts, fonts, or network. Renders only from
 * the tool result the host passes in, and writes text with textContent.
 */
export const COACH_APP_HTML = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light dark;font-family:Tahoma,system-ui,sans-serif;--line:#d4d4d8;--fill:#10b98126;--muted:#71717a}
body{margin:0;padding:12px;font-size:14px;line-height:1.6}
.docs{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.doc{position:relative;overflow:hidden;border:1px solid var(--line);border-radius:6px;padding:8px}
.doc .ink{position:absolute;inset-inline:0;bottom:0;background:var(--fill)}
.doc b,.doc span{position:relative;display:block}.doc span{color:var(--muted);font-size:12px}
ul{padding-inline-start:18px}li{margin:4px 0}.error{color:#dc2626}.warning{color:#b45309}
</style></head><body>
<div class="docs" id="docs"></div><ul id="issues"></ul>
<script>
(function(){
  var TITLES={bmc:"مخطط نموذج العمل",valueMatrix:"مصفوفة القيمة",competitors:"تحليل المنافسين",feasibility:"دراسة الجدوى"};
  var nextId=1;
  function send(msg){window.parent.postMessage(Object.assign({jsonrpc:"2.0"},msg),"*");}
  function render(data){
    if(!data)return;
    var docs=data.documents||(data.progress&&data.progress.docs);var root=document.getElementById("docs");
    if(docs){root.textContent="";Object.keys(TITLES).forEach(function(k){var p=docs[k];if(!p)return;
      var d=document.createElement("div");d.className="doc";var ink=document.createElement("div");ink.className="ink";ink.style.height=(p.pct|0)+"%";
      var b=document.createElement("b");b.textContent=TITLES[k];var s=document.createElement("span");s.textContent=p.done+" / "+p.total;
      d.appendChild(ink);d.appendChild(b);d.appendChild(s);root.appendChild(d);});}
    var list=document.getElementById("issues");list.textContent="";
    (data.issues||[]).slice(0,12).forEach(function(i){var li=document.createElement("li");li.className=i.severity||"";
      li.textContent=(i.message&&(i.message.ar||i.message.en))||"";list.appendChild(li);});
  }
  window.addEventListener("message",function(e){
    var m=e.data;if(!m||m.jsonrpc!=="2.0")return;
    if(m.method==="ui/notifications/tool-result"){var r=m.params||{};var sc=r.structuredContent;render(sc&&(sc.data||sc));}
  });
  send({id:nextId++,method:"ui/initialize",params:{appInfo:{name:"ideaup-coach",version:"1"},appCapabilities:{},protocolVersion:"2026-01-26"}});
  send({method:"ui/notifications/initialized",params:{}});
})();
</script></body></html>`;

export function registerCoachApp(server: McpServer) {
  if (!mcpAppsEnabled()) return;
  server.registerResource("coach-progress-app", COACH_APP_URI, {
    title: "Founder coach progress", description: "Interactive view of the four SME Authority forms' progress.", mimeType: MCP_APP_MIME,
  }, async (uri: URL) => ({ contents: [{ uri: uri.href, mimeType: MCP_APP_MIME, text: COACH_APP_HTML }] }));
}
