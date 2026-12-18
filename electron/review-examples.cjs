'use strict';
// Shareable examples for a private review. Each one is fixed, authored content
// about a kind of change (a kept draft, a moved limit…), never the reviewed
// project: the only input is an id from this list. The page is one file with
// no external requests, scripts, fonts, images, storage or links, so it
// works offline wherever it's opened. Its policy allows only its own code.
const crypto = require('node:crypto');

const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

const EXAMPLES = {
  draft: {
    title: 'Typed text should stay',
    lead: 'A test types a message, presses Escape and opens the box again. Then it reads the box.',
    steps: [
      ['type', 'Type', '“See you at 6”'],
      ['key', 'Press', 'Escape'],
      ['open', 'Open', 'the box again'],
      ['read', 'Read', 'the box', '“See you at 6”'],
    ],
    ask: 'Is the text still there?',
    choices: ['Yes, still there', 'No, it’s gone'],
    right: 0,
    why: 'Yes. The last step expects “See you at 6”, the same text typed first. A test like this protects a draft that someone is still writing.',
    hint: 'Look at what the last step expects to read.',
    play: `
      <div class="mock">
        <div class="box" data-box>
          <label for="msg">Message</label>
          <textarea id="msg" rows="2" maxlength="80">See you at 6</textarea>
        </div>
        <p class="pill" data-pill hidden>Message · closed</p>
        <div class="row">
          <button type="button" data-act="escape">Press Escape</button>
          <button type="button" data-act="open" disabled>Open again</button>
        </div>
        <label class="switch"><input type="checkbox" data-keep checked> Keep the draft</label>
        <p class="out" role="status" data-out>Edit the text, then press Escape.</p>
      </div>`,
  },
  limit: {
    title: 'A limit moved',
    lead: 'Free shipping used to start at $70. After this change it starts at $80.',
    code: ['if (total >= 70) return 0;', 'if (total >= 80) return 0;'],
    ask: 'An order of $75. Is shipping free now?',
    choices: ['Yes', 'No'],
    right: 1,
    why: 'No. 75 >= 80 is false, so the order pays $5. Before the change, 75 >= 70 was true and shipping was free.',
    hint: 'Put 75 into the new line, marked +.',
    play: `
      <label class="range">Order total <output data-total>$75</output>
        <input type="range" min="60" max="90" value="75" data-range aria-label="Order total in dollars">
      </label>
      <div class="pair">
        <div><span>Before · free from $70</span><b data-before></b></div>
        <div><span>Now · free from $80</span><b data-now></b></div>
      </div>`,
  },
  expectation: {
    title: 'A test changed its answer',
    lead: 'The same check, with a different expected result. The test now asks for a different behavior.',
    code: ['expect(discount(100)).toBe(10);', 'expect(discount(100)).toBe(15);'],
    ask: 'What does the test expect from discount(100) now?',
    choices: ['10', '15'],
    right: 1,
    why: '15. Only the expected value changed, so a $100 order should now get $15 off. Running the test shows whether the code agrees.',
    hint: 'The line marked + is the new expectation.',
    play: `
      <p class="label" id="ret">Suppose the code returns…</p>
      <div class="row" role="group" aria-labelledby="ret">
        <button type="button" data-ret="10" aria-pressed="true">10</button>
        <button type="button" data-ret="15" aria-pressed="false">15</button>
      </div>
      <div class="pair">
        <div><span>Old test · expects 10</span><b data-old></b></div>
        <div><span>New test · expects 15</span><b data-new></b></div>
      </div>`,
  },
  once: {
    title: 'Two opens, one download',
    lead: 'While a project downloads, someone opens a file. A test counts the downloads and expects one.',
    steps: [
      ['start', 'Start', 'a download'],
      ['open', 'Open', 'a file'],
      ['read', 'Count', 'downloads', '1 download'],
    ],
    ask: 'How many downloads does the test expect?',
    choices: ['1', '2'],
    right: 0,
    why: 'One. The file waits for the download that is already running instead of starting another.',
    hint: 'The second step happens while the first download is still running.',
    play: `
      <div class="mock">
        <div class="bar" aria-hidden="true"><span data-progress></span></div>
        <div class="row">
          <button type="button" data-act="start">Start download</button>
          <button type="button" data-act="file">Open a file</button>
          <button type="button" data-act="ask">Ask a question</button>
        </div>
        <label class="switch"><input type="checkbox" data-share checked> Share the running download</label>
        <p class="out" role="status">Downloads started: <b data-count>0</b> <span data-state></span></p>
      </div>`,
  },
  guard: {
    title: 'Stop early',
    lead: 'A function returns before saving when there is nothing to save.',
    code: ['', 'if (!text) return;'],
    ask: 'If text is empty, does the save happen?',
    choices: ['Yes', 'No'],
    right: 1,
    why: 'No. Empty text counts as false, so !text is true and the function returns before it saves.',
    hint: 'Work out !text for an empty string first.',
    play: `
      <label class="field">text <input data-text maxlength="40" placeholder="Type a note"></label>
      <p class="out" role="status" data-out></p>`,
  },
  fallback: {
    title: 'Zero is not missing',
    lead: '?? uses the fallback only for null or undefined. || also replaces 0 and empty text.',
    code: ['const shown = count || 10;', 'const shown = count ?? 10;'],
    ask: 'If count is 0, what does count ?? 10 give back?',
    choices: ['0', '10'],
    right: 0,
    why: '0. Zero is a real value, so ?? keeps it. With ||, zero counts as false and 10 would replace it.',
    hint: 'Is 0 null or undefined?',
    play: `
      <p class="label" id="cnt">count is…</p>
      <div class="row" role="group" aria-labelledby="cnt">
        <button type="button" data-val="0" aria-pressed="true">0</button>
        <button type="button" data-val="3" aria-pressed="false">3</button>
        <button type="button" data-val="null" aria-pressed="false">null</button>
        <button type="button" data-val="undefined" aria-pressed="false">undefined</button>
      </div>
      <div class="pair">
        <div><span>count ?? 10</span><b data-a></b></div>
        <div><span>count || 10</span><b data-b></b></div>
      </div>`,
  },
  keys: {
    title: 'Separate saves',
    lead: 'Each note is saved under its own key, so two open tabs keep both notes.',
    code: ["save('draft', text);", "save('draft:' + id, text);"],
    ask: 'Two tabs save note 1 and note 2. How many saved notes remain?',
    choices: ['One', 'Two'],
    right: 1,
    why: 'Two. The keys differ (draft:1 and draft:2), so the second save leaves the first one alone.',
    hint: 'Compare the keys the two saves use.',
    play: `
      <div class="row">
        <button type="button" data-act="a">Tab A saves note 1</button>
        <button type="button" data-act="b">Tab B saves note 2</button>
        <button type="button" data-act="clear">Clear</button>
      </div>
      <label class="switch"><input type="checkbox" data-id checked> The key includes the note id</label>
      <table><thead><tr><th scope="col">Key</th><th scope="col">Saved</th></tr></thead><tbody data-table></tbody></table>`,
  },
  text: {
    title: 'The words on the page changed',
    lead: 'A page has a title for the browser tab and a heading on the page. They can say different things.',
    code: ['<title>Shop</title>', '<title>Shop · Free returns</title>'],
    ask: 'Which text names the browser tab now?',
    choices: ['Welcome back', 'Shop · Free returns'],
    right: 1,
    why: 'Shop · Free returns. The browser reads the tab name from the title element. The heading labels the page itself.',
    hint: 'The tab name comes from the title element.',
    play: `
      <label class="field">Title <input data-title maxlength="60" value="Shop · Free returns"></label>
      <label class="field">Heading <input data-heading maxlength="60" value="Welcome back"></label>
      <div class="browser"><p class="tab" data-tab></p><p class="page" data-h></p></div>`,
  },
  missing: {
    title: 'Missing data, no crash',
    lead: 'Optional chaining reads a property only when the thing before ?. is there.',
    code: ['const name = user.name;', 'const name = user?.name;'],
    ask: 'Before the profile loads, user is null. What does user?.name give back?',
    choices: ['An error', 'undefined'],
    right: 1,
    why: 'undefined. The ?. stops at null and gives undefined instead of throwing. The old line, user.name, would throw an error.',
    hint: 'Look at the character just before the dot.',
    play: `
      <p class="label" id="usr">user is…</p>
      <div class="row" role="group" aria-labelledby="usr">
        <button type="button" data-user="null" aria-pressed="true">null</button>
        <button type="button" data-user="ada" aria-pressed="false">{ name: 'Ada' }</button>
      </div>
      <div class="pair">
        <div><span>user.name</span><b data-plain></b></div>
        <div><span>user?.name</span><b data-safe></b></div>
      </div>`,
  },
  shown: {
    title: 'Shown only when there is something to show',
    lead: 'A list appears only when it has items. With none, the page shows nothing in its place.',
    code: ['', '{items.length > 0 && <List items={items} />}'],
    ask: 'With no items, does the list appear?',
    choices: ['Yes', 'No'],
    right: 1,
    why: 'No. 0 > 0 is false, so the && stops before the list.',
    hint: 'Work out items.length > 0 when the length is 0.',
    play: `
      <label class="range">Items <output data-count>0</output>
        <input type="range" min="0" max="4" value="0" data-items aria-label="Number of items">
      </label>
      <p class="out" role="status" data-out></p>`,
  },
};
const IDS = Object.freeze(Object.keys(EXAMPLES));

const STYLE = `
:root{color-scheme:light dark;--bg:#f7f6f3;--panel:#fff;--ink:#1d1b20;--ink2:#56525e;--ink3:#66606e;--line:#e4e1ea;--violet:#6b4fd8;--violet-ink:#5b3fc4;--violet-soft:#efeafe;--mint:#e3f5ec;--mint-ink:#1f7a4f;--rose:#fdeaea;--rose-ink:#b3263a;--radius:16px}
@media (prefers-color-scheme:dark){:root{--bg:#17161a;--panel:#222026;--ink:#f1eff5;--ink2:#c3bfcc;--ink3:#9c97a7;--line:#38343f;--violet:#a48bff;--violet-ink:#c2b2ff;--violet-soft:#2e2843;--mint:#173528;--mint-ink:#7fdcab;--rose:#3e1f25;--rose-ink:#ff9aa8}}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif}
main{max-width:680px;margin:0 auto;padding:clamp(20px,5vw,48px) 16px 40px}
.badge{display:inline-block;font-size:13px;font-weight:600;color:var(--violet-ink);background:var(--violet-soft);border-radius:999px;padding:4px 11px}
h1{font-size:clamp(26px,5vw,34px);line-height:1.15;letter-spacing:-.02em;margin:14px 0 6px}
h2{font-size:19px;margin:0 0 12px}
.lead{color:var(--ink2);margin:0 0 22px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:18px;margin:0 0 16px}
ol.steps{list-style:none;margin:0 0 16px;padding:0;display:flex;flex-wrap:wrap;gap:10px}
ol.steps li{flex:1 1 120px;min-width:0;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px;display:grid;gap:2px;position:relative}
ol.steps li i{font-style:normal;font-size:12px;font-weight:700;color:var(--violet-ink);background:var(--violet-soft);border-radius:8px;width:30px;height:30px;display:grid;place-items:center;margin-bottom:6px}
ol.steps b{font-size:14px}ol.steps span{color:var(--ink2);font-size:14px;overflow-wrap:anywhere}
ol.steps li.mystery{border-style:dashed}
.code{font:13px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;border-radius:14px;overflow:hidden;border:1px solid var(--line);margin:0 0 16px}
.code div{padding:9px 14px;white-space:pre-wrap;overflow-wrap:anywhere}
.code .del{background:var(--rose);color:var(--rose-ink)}.code .add{background:var(--mint);color:var(--mint-ink)}
.code .del::before{content:"−  "}.code .add::before{content:"+  "}
.predict{background:var(--violet-soft)}
.row{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}
button{font:inherit;font-size:15px;font-weight:600;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:11px;padding:9px 15px;min-height:42px;cursor:pointer}
button:hover:not(:disabled){border-color:var(--violet)}
button:disabled{opacity:.5;cursor:default}
button[aria-pressed=true]{border-color:var(--violet);color:var(--violet-ink)}
button.right{background:var(--mint);border-color:var(--mint-ink);color:var(--mint-ink)}
button.wrong{background:var(--rose);border-color:var(--rose-ink);color:var(--rose-ink)}
:focus-visible{outline:3px solid var(--violet);outline-offset:2px}
.result{margin:4px 0 0;min-height:1.5em;color:var(--ink2)}
.label{margin:0 0 8px;color:var(--ink2);font-size:14px}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.pair div{background:var(--bg);border-radius:12px;padding:12px;min-width:0}
.pair span{display:block;font-size:13px;color:var(--ink3)}.pair b{display:block;font-size:18px;margin-top:2px}
.mock{display:grid;gap:10px}
.box{display:grid;gap:6px}.box label,.field{font-size:14px;color:var(--ink2);display:grid;gap:6px;margin:0 0 10px}
textarea,input:not([type]),input[type=range]{font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:9px 11px;width:100%}
input[type=range]{padding:0;accent-color:var(--violet);min-height:32px;border:0;background:none}
.range{display:grid;gap:6px;margin:0 0 12px;font-size:14px;color:var(--ink2)}.range output{font-weight:700;color:var(--ink)}
.pill{margin:0;border:1px solid var(--line);border-radius:999px;padding:8px 14px;color:var(--ink2);width:max-content}
.switch{display:flex;gap:8px;align-items:center;font-size:14px;color:var(--ink2)}
.switch input{width:18px;height:18px;accent-color:var(--violet)}
.out{margin:0;padding:11px 13px;border-radius:12px;background:var(--bg);min-height:2.6em}
.bar{height:8px;border-radius:99px;background:var(--bg);overflow:hidden}.bar span{display:block;height:100%;width:0;background:var(--violet);transition:width .25s linear}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:8px;border-bottom:1px solid var(--line)}th{color:var(--ink3);font-weight:600}
.browser{border:1px solid var(--line);border-radius:12px;overflow:hidden}
.tab{margin:0;padding:8px 12px;background:var(--bg);font-size:13px;color:var(--ink2);border-bottom:1px solid var(--line)}
.page{margin:0;padding:18px 14px;font-size:22px;font-weight:700}
footer{margin-top:26px;color:var(--ink3);font-size:13px}
footer p{margin:4px 0}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
@media (max-width:420px){.pair{grid-template-columns:1fr}}
`;

// One small program for every example. It changes text and attributes only:
// no HTML from input, no storage and no requests. The only timer animates one
// pretend download and stops when it finishes.
const SCRIPT = `
(function(){
var kind=document.body.getAttribute('data-example');
// In the app only, let Escape close the host sheet even when a control in
// the sandbox has focus. The saved file never sends a message.
if(location.protocol==='play:'&&parent!==window){
  // Finish dispatching the key before the host removes the focused frame.
  document.addEventListener('keyup',function(e){
    if(e.key!=='Escape'||e.isComposing||e.defaultPrevented)return;
    requestAnimationFrame(function(){
      parent.postMessage('bento:example:escape',location.ancestorOrigins[0]||'app://bento');
    });
  });
}
var $=function(s){return document.querySelector(s)};
var all=function(s){return Array.prototype.slice.call(document.querySelectorAll(s))};
var calm=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
var group=$('[data-choices]'),result=$('[data-result]'),play=$('[data-play]'),mystery=$('[data-mystery]');
var right=Number(group.getAttribute('data-right'));
all('[data-choice]').forEach(function(b){b.addEventListener('click',function(){
  var i=Number(b.getAttribute('data-choice'));
  if(group.getAttribute('data-done'))return;
  all('[data-choice]').forEach(function(x){x.classList.remove('wrong');x.setAttribute('aria-pressed','false')});
  b.setAttribute('aria-pressed','true');
  if(i===right){b.classList.add('right');group.setAttribute('data-done','1');
    all('[data-choice]').forEach(function(x){if(x!==b)x.disabled=true});
    result.textContent='That\\u2019s right. '+result.getAttribute('data-why');
    if(mystery)mystery.textContent=mystery.getAttribute('data-value');
    play.hidden=false;
  }else{b.classList.add('wrong');result.textContent='Not quite. '+result.getAttribute('data-hint')}
})});
function pressed(sel,el){all(sel).forEach(function(x){x.setAttribute('aria-pressed',String(x===el))})}
if(kind==='draft'){
  var box=$('[data-box]'),pill=$('[data-pill]'),area=$('#msg'),keep=$('[data-keep]'),out=$('[data-out]');
  var esc=$('[data-act=escape]'),open=$('[data-act=open]'),typed='';
  esc.addEventListener('click',function(){typed=area.value;box.hidden=true;pill.hidden=false;esc.disabled=true;open.disabled=false;out.textContent='Closed. Now open it again.';open.focus()});
  open.addEventListener('click',function(){area.value=keep.checked?typed:'';box.hidden=false;pill.hidden=true;esc.disabled=false;open.disabled=true;
    out.textContent=keep.checked?'Still \\u201c'+area.value+'\\u201d. A check like the last step passes.':'The box is empty. A check like the last step would fail.';area.focus()});
}
if(kind==='limit'){
  var range=$('[data-range]'),total=$('[data-total]');
  var fee=function(t,min){return t>=min?'Free':'$5'};
  var show=function(){var t=Number(range.value);total.textContent='$'+t;$('[data-before]').textContent=fee(t,70);$('[data-now]').textContent=fee(t,80)};
  range.addEventListener('input',show);show();
}
if(kind==='expectation'){
  var test=function(v){var ret=Number(v);$('[data-old]').textContent=ret===10?'Passes':'Fails';$('[data-new]').textContent=ret===15?'Passes':'Fails'};
  all('[data-ret]').forEach(function(b){b.addEventListener('click',function(){pressed('[data-ret]',b);test(b.getAttribute('data-ret'))})});test('10');
}
if(kind==='once'){
  var count=0,running=false,step=0,timer=null,bar=$('[data-progress]'),state=$('[data-state]'),share=$('[data-share]');
  var paint=function(){$('[data-count]').textContent=String(count);bar.style.width=(running?step:0)+'%'};
  var finish=function(){running=false;step=0;clearInterval(timer);timer=null;state.textContent='\\u00b7 finished';paint()};
  var begin=function(){count++;running=true;step=calm?100:8;state.textContent='\\u00b7 downloading';paint();clearInterval(timer);
    timer=setInterval(function(){step+=calm?100:12;if(step>=100)finish();else paint()},calm?1200:250)};
  $('[data-act=start]').addEventListener('click',function(){if(!running)begin()});
  ['file','ask'].forEach(function(k){$('[data-act='+k+']').addEventListener('click',function(){
    if(running&&share.checked){state.textContent='\\u00b7 joined the running download';return}begin()})});
  paint();
}
if(kind==='guard'){
  var input=$('[data-text]'),o=$('[data-out]');
  var check=function(){o.textContent=input.value?'Runs save(\\u201c'+input.value+'\\u201d)':'Returns early. Nothing is saved.'};
  input.addEventListener('input',check);check();
}
if(kind==='fallback'){
  var vals={'0':0,'3':3,'null':null,'undefined':undefined};
  var f=function(k){var v=vals[k];var a=(v===null||v===undefined)?10:v;var b=v?v:10;$('[data-a]').textContent=String(a);$('[data-b]').textContent=String(b)};
  all('[data-val]').forEach(function(b){b.addEventListener('click',function(){pressed('[data-val]',b);f(b.getAttribute('data-val'))})});f('0');
}
if(kind==='keys'){
  var store={},rows=$('[data-table]'),withId=$('[data-id]');
  var draw=function(){rows.textContent='';Object.keys(store).forEach(function(k){var tr=document.createElement('tr');var a=document.createElement('td');var b=document.createElement('td');a.textContent=k;b.textContent=store[k];tr.appendChild(a);tr.appendChild(b);rows.appendChild(tr)});
    if(!Object.keys(store).length){var tr=document.createElement('tr');var td=document.createElement('td');td.colSpan=2;td.textContent='Nothing saved yet.';tr.appendChild(td);rows.appendChild(tr)}};
  var save=function(id,text){store[withId.checked?'draft:'+id:'draft']=text;draw()};
  $('[data-act=a]').addEventListener('click',function(){save(1,'Note 1 from tab A')});
  $('[data-act=b]').addEventListener('click',function(){save(2,'Note 2 from tab B')});
  $('[data-act=clear]').addEventListener('click',function(){store={};draw()});draw();
}
if(kind==='missing'){
  var u=function(k){$('[data-plain]').textContent=k==='ada'?'Ada':'TypeError';$('[data-safe]').textContent=k==='ada'?'Ada':'undefined'};
  all('[data-user]').forEach(function(b){b.addEventListener('click',function(){pressed('[data-user]',b);u(b.getAttribute('data-user'))})});u('null');
}
if(kind==='shown'){
  var items=$('[data-items]'),n=$('[data-count]'),seen=$('[data-out]');
  var paint2=function(){var k=Number(items.value);n.textContent=String(k);seen.textContent=k>0?'Shows the list with '+k+(k===1?' item':' items'):'Shows nothing'};
  items.addEventListener('input',paint2);paint2();
}
if(kind==='text'){
  var title=$('[data-title]'),heading=$('[data-heading]');
  var sync=function(){$('[data-tab]').textContent=title.value||'(no title)';$('[data-h]').textContent=heading.value||'(no heading)'};
  title.addEventListener('input',sync);heading.addEventListener('input',sync);sync();
}
})();
`;

const sha = (s) => `'sha256-${crypto.createHash('sha256').update(s, 'utf8').digest('base64')}'`;
const POLICY = [
  "default-src 'none'",
  `style-src ${sha(STYLE)}`,
  `script-src ${sha(SCRIPT)}`,
  "img-src 'none'",
  "font-src 'none'",
  "connect-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function steps(list) {
  const icons = { type: 'Aa', key: 'esc', open: '↺', read: '?', start: '↓' };
  return `<ol class="steps" aria-label="What the test does">${list
    .map(
      ([icon, verb, text, reveal]) =>
        `<li${reveal ? ' class="mystery"' : ''}><i aria-hidden="true">${esc(icons[icon] || '•')}</i><b>${esc(verb)}</b><span${reveal ? ` data-mystery data-value="${esc(reveal)}"` : ''}>${esc(text)}</span></li>`,
    )
    .join('')}</ol>`;
}
function code([before, after]) {
  return `<div class="code" aria-label="The change">${before ? `<div class="del">${esc(before)}</div>` : ''}<div class="add">${esc(after)}</div></div>`;
}

function exampleHtml(id) {
  if (typeof id !== 'string' || !Object.hasOwn(EXAMPLES, id)) throw new Error('Unknown example.');
  const e = EXAMPLES[id];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${POLICY}">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="light dark">
<title>${esc(e.title)} · Illustrative example</title>
<style>${STYLE}</style>
</head>
<body data-example="${esc(id)}">
<main>
<p class="badge">Illustrative example · Not from a real project</p>
<h1>${esc(e.title)}</h1>
<p class="lead">${esc(e.lead)}</p>
${e.steps ? steps(e.steps) : code(e.code)}
<section class="card predict" aria-labelledby="ask">
<h2 id="ask">${esc(e.ask)}</h2>
<div class="row" role="group" aria-labelledby="ask" data-choices data-right="${e.right}">${e.choices
    .map(
      (c, i) => `<button type="button" data-choice="${i}" aria-pressed="false">${esc(c)}</button>`,
    )
    .join('')}</div>
<p class="result" role="status" aria-live="polite" data-result data-why="${esc(e.why)}" data-hint="${esc(e.hint)}"></p>
</section>
<section class="card" aria-label="Try it" data-play hidden>
<h2>Try it</h2>${e.play}
</section>
<footer>
<p>Bento made this page from an example it ships with. It isn’t taken from anyone’s code.</p>
<p>It works offline. It loads nothing and saves nothing.</p>
</footer>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

const fileName = (id) => `Bento example – ${EXAMPLES[id].title}.html`;
const titleOf = (id) => EXAMPLES[id]?.title || '';

module.exports = { IDS, exampleHtml, fileName, titleOf };
