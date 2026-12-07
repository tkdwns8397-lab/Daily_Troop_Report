import * as cloud from './cloud.js';
import { units, categories, fresh, koreaDay, absent, headCount, encode, decode, aggregate, format, legacyDraft } from './report.js';

const $ = id => document.getElementById(id);
const el = (tag, text, parent, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  if (parent) parent.append(n);
  return n;
};
function button(parent, label, fn, cls) {
  const b = el('button', label, parent, cls); b.type = 'button'; b.onclick = fn; return b;
}
function notice(text = '', error = false) { $('message').textContent = text; $('message').className = error ? 'err' : ''; }
function explain(err) {
  if (location.hostname === '127.0.0.1') console.warn(err.code || 'app', err.message);
  const reasons = {
    'auth/invalid-credential':'이메일과 비밀번호를 확인하세요.', 'auth/user-not-found':'이메일과 비밀번호를 확인하세요.',
    'auth/wrong-password':'이메일과 비밀번호를 확인하세요.', 'auth/too-many-requests':'로그인 시도가 많습니다. 잠시 후 다시 시도하세요.',
    'auth/network-request-failed':'인터넷 연결을 확인하세요.', 'permission-denied':'보고 권한이 없습니다. 관리자에게 계정의 담당 단위와 Firestore 규칙을 확인해 달라고 요청하세요.',
    'unavailable':'서버와 연결할 수 없습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.',
    'auth/operation-not-allowed':'Firebase에서 이메일/비밀번호 로그인을 활성화해 주세요.'
  };
  return reasons[err.code] || (err.code ? '요청을 완료하지 못했습니다 (' + err.code + ').' : err.message);
}
let generation = 0, stops = [], account = null, access = null;
let today = koreaDay(), day = today, form, base, busy = false, legacy = null;
let reports = {}, confirmed = new Set(), detail = false, drawn;
const validGeneration = id => generation === id;
function clearView() {
  generation++; stops.forEach(stop => stop()); stops = []; busy = false; drawn = null;
  $('work').replaceChildren(); notice();
}
function title(text, label) {
  $('heading').textContent = text; $('eyebrow').textContent = label;
  $('day').textContent = day; $('day').dateTime = day;
}
function draftKey() { return 'dtr4:' + account.uid + ':' + access.unit + ':' + day; }
function stash() {
  try { sessionStorage.setItem(draftKey(), JSON.stringify({ form, base })); } catch { /* Online submission still works. */ }
}
function dropDraft() { try { sessionStorage.removeItem(draftKey()); } catch {} }
function oldForm() {
  try { return JSON.parse(sessionStorage.getItem(draftKey())); } catch { return null; }
}
async function renderUser(user) {
  clearView(); const id = generation;
  account = user; access = null; day = today = koreaDay();
  $('boot').hidden = true; $('signin').hidden = !!user; $('work').hidden = !user; $('signout').hidden = !user;
  $('identity').textContent = '일일 인원보고'; title('일일 인원보고', '보고 계정');
  if (!user) return;
  notice('계정 권한을 확인하고 있습니다.');
  try {
    const role = await cloud.member(user.uid);
    if (!validGeneration(id)) return;
    if (!role || (role.role !== 'company' && !(role.role === 'unit' && Object.hasOwn(units, role.unit))))
      throw Error('이 계정에 보고 단위가 배정되지 않았습니다. 관리자에게 계정 등록을 요청하세요.');
    access = role;
    $('identity').textContent = role.role === 'company' ? '중대' : units[role.unit];
    if (role.role === 'company') openCompany(); else await openIndividual();
  } catch (e) { if (validGeneration(id)) retry(e, () => renderUser(user)); }
}
function retry(e, fn) {
  notice(explain(e), true);
  button($('message'), '다시 불러오기', fn, 'small retry');
}
function metrics(parent) {
  const row = el('div',undefined,parent,'statrow');
  return ['총원','열외','현재원'].map(label => el('strong','―',el('div',label,row)));
}
function showMetrics(nodes, data) {
  const missing = absent(data), total = Number(data.total);
  [data.total === '' ? '―' : total, missing, data.total === '' || total < missing ? '―' : total-missing]
    .forEach((v,i) => nodes[i].textContent = v);
}
async function sendText(text, share, target) {
  try {
    if (share && navigator.share) {
      await navigator.share({ text });
      return;
    }
    if (!navigator.clipboard) throw Error();
    await navigator.clipboard.writeText(text);
    notice(share ? '보고문을 복사했습니다. 카카오톡 대화방에 붙여넣으세요.' : '보고문을 복사했습니다.');
  } catch (e) {
    if (e.name === 'AbortError') return;
    const selection = window.getSelection(), range = document.createRange();
    range.selectNodeContents(target); selection.removeAllRanges(); selection.addRange(range);
    notice('보고문을 선택했습니다. 길게 눌러 복사한 뒤 카카오톡에 붙여넣으세요.');
  }
}
function preview(parent, company) {
  const box = el('aside',undefined,parent,'card preview');
  el('h2','보고문 미리보기',box);
  if (company) {
    const label = el('label',undefined,box,'check'), toggle = el('input',undefined,label);
    toggle.type = 'checkbox'; toggle.checked = detail; label.append('상세내용 포함');
    toggle.onchange = () => { detail = toggle.checked; updateCompany(); };
  }
  const output = el('pre','',box), actions = el('div',undefined,box,'actions');
  const share = button(actions,'카카오톡 공유',() => sendText(output.textContent,true,output),company ? 'primary' : '');
  const copy = button(actions,'복사',() => sendText(output.textContent,false,output));
  const note = el('p','',box,'hint');
  return { output, share, copy, note };
}
async function openIndividual(ignoreLocal = false) {
  clearView(); const id = generation; day = today = koreaDay();
  title(units[access.unit] + ' 개별 보고','개별 보고'); notice('제출 기록을 불러오는 중입니다.');
  try {
    const row = await cloud.loadDraft(access.unit,day);
    if (!validGeneration(id)) return;
    form = row.data ? decode(row.data) : fresh(); base = row.source === day ? row.data.revision : 0;
    const local = ignoreLocal ? null : oldForm();
    const conflict = local && local.base !== base;
    if (local && !conflict && Array.isArray(local.form?.groups)) form = local.form;
    try { legacy = legacyDraft(access.unit,localStorage); } catch { legacy = null; }
    renderForm();
    if (conflict) notice('다른 기기에서 수정한 최신 보고를 열었습니다. 입력값을 확인하세요.');
    else if (local) notice('이 탭에서 작성 중이던 내용을 복원했습니다.');
    else if (base) notice('오늘 제출한 보고를 열었습니다. 수정한 뒤 다시 제출할 수 있습니다.');
    else if (row.source) notice(row.source + ' 보고를 초안으로 불러왔습니다. 오늘 변동사항을 확인하고 제출하세요.');
    else notice();
  } catch (e) { if (validGeneration(id)) retry(e,() => openIndividual()); }
}
function renderForm() {
  const area = $('work'); area.replaceChildren();
  const grid = el('div',undefined,area,'desk'), card = el('section',undefined,grid,'card');
  const section = el('div',undefined,card,'row');
  el('h2','인원 입력',section);
  if (legacy && !base) button(section,'기존 기기 초안 가져오기',() => {
    if (!confirm('현재 입력을 이 기기에 저장된 이전 초안으로 바꿀까요?')) return;
    form = structuredClone(legacy); stash(); renderForm();
  },'small');
  const label = el('label','총원',card,'fieldTitle'); label.htmlFor='total';
  const total = el('input',undefined,card); total.type='number'; total.id='total'; total.min='0'; total.max='9999'; total.step='1'; total.inputMode='numeric'; total.value=form.total;
  total.oninput = () => { form.total = total.value; changed(); };
  const numbers = metrics(card); el('h3','열외 상세내용',card);
  el('p','한 줄을 한 명으로 셉니다. 같은 항목에 두 명이면 두 줄로 입력하세요.',card,'hint');
  const badges = [];
  form.groups.forEach((g,i) => {
    const group = el('div',undefined,card,'group'), head = el('div',undefined,group,'row');
    const label = el('label',i < categories.length ? g.name : '기타 항목',head);
    label.htmlFor = 'group-'+i;
    badges.push(el('span','',head));
    if (i >= categories.length) {
      const name = el('input',undefined,group);
      name.setAttribute('aria-label','기타 항목 이름'); name.placeholder='항목 이름'; name.value=g.name;
      name.oninput = () => {g.name=name.value;changed();};
      button(group,'항목 삭제',() => {
        if (g.text.trim() && !confirm('이 항목의 입력 내용도 지울까요?')) return;
        form.groups.splice(i,1);stash();renderForm();
      },'small');
    }
    const input = el('textarea',undefined,group); input.rows=1; input.id=label.htmlFor;
    input.placeholder='대상자 또는 인원 구분 · 필요한 사유'; input.value=g.text;
    input.oninput = () => { g.text=input.value; changed(); };
  });
  button(card,'+ 기타 항목',() => {
    form.groups.push({name:'',text:''}); stash(); renderForm();
    const names = $('work').querySelectorAll('input[aria-label="기타 항목 이름"]');
    names[names.length-1]?.focus();
  },'small');
  const right = el('div',undefined,grid,'stack');
  const actionBox = el('section',undefined,right,'card');
  el('h2','제출',actionBox); const prompt=el('p','',actionBox,'hint');
  const actions=el('div',undefined,actionBox,'actions');
  const save = button(actions,'제출',submitForm,'primary');
  button(actions,'최신 보고 불러오기',() => {
    if (!oldForm() || confirm('작성 중인 내용을 서버의 최신 보고로 바꿀까요?')) {dropDraft();openIndividual(true);}
  },'small');
  const p = preview(right,false);
  drawn = { numbers, badges, save, prompt, ...p };
  updateForm();
}
function changed() { stash(); notice(); updateForm(); }
function updateForm() {
  const d=drawn; if (!d) return;
  showMetrics(d.numbers,form); d.badges.forEach((n,i) => n.textContent = headCount(form.groups[i].text)+'명');
  let msg=''; try { encode(form); } catch(e) {msg=e.message;}
  d.save.textContent=busy?'제출 중…':base?'수정 제출':'제출';
  d.save.disabled=!!msg||busy; d.share.disabled=d.copy.disabled=!!msg||busy;
  d.prompt.textContent=base?'오늘 보고를 수정하면 기존 제출 건에 반영됩니다.':'제출하면 중대 종합보고에 반영됩니다.';
  d.output.textContent=msg?'입력 후 보고문을 확인할 수 있습니다.':format(form,units[access.unit],day,true);
  d.note.textContent=msg||'공유할 앱에서 카카오톡을 선택하세요. 공유와 제출은 별개입니다.';
  d.note.classList.toggle('warn',!!msg);
}
async function submitForm() {
  if (busy) return;
  const id=generation;
  try {
    const payload=encode(form);
    busy=true;updateForm();$('work').querySelectorAll('input,textarea,button').forEach(n=>n.disabled=true);
    const rev = await cloud.submit(access.unit,day,account.uid,payload,base);
    if (!validGeneration(id)) return;
    base=rev;dropDraft();notice('제출 완료 · 중대 종합보고에 반영했습니다.');
  } catch(e) {if(validGeneration(id)) notice(explain(e),true);}
  finally {if(validGeneration(id)){busy=false;renderForm();}}
}
function openCompany() {
  clearView(); const id=generation; reports={}; confirmed=new Set();
  title('중대 종합 보고','종합 보고');
  const grid=el('div',undefined,$('work'),'desk'), card=el('section',undefined,grid,'card');
  const header=el('div',undefined,card,'row'); el('h2','단위별 제출 현황',header);
  const pick=el('label','보고일',card,'datepick'), date=el('input',undefined,pick);
  date.type='date'; date.max=koreaDay(); date.value=day;
  date.onchange=()=>{if(date.value && date.validity.valid){day=date.value;openCompany();}};
  const progress=el('p','',card,'hint'); const numbers=metrics(card);
  const roster=el('ul',undefined,card,'roster');
  drawn={ numbers, roster, progress, ...preview(grid,true) };updateCompany();
  for(const unit of Object.keys(units)) stops.push(cloud.watch(unit,day,(report,online)=>{
    if(!validGeneration(id))return;
    reports[unit]=report;
    if(online) confirmed.add(unit);else confirmed.delete(unit);
    updateCompany();
  },e=>{if(validGeneration(id)){confirmed.delete(unit);delete reports[unit];updateCompany();retry(e,openCompany);}}));
}
function updateCompany() {
  const d=drawn;if(!d)return;
  const ids=Object.keys(units);
  const received=ids.filter(u=>reports[u]).length;
  const complete=received===ids.length && confirmed.size===ids.length;
  const sum=aggregate(reports);showMetrics(d.numbers,sum);
  d.progress.textContent='제출 '+received+' / '+ids.length+' · '+(complete?'집계 완료':'제출분 소계');
  d.roster.replaceChildren();
  for (const [unit,name] of Object.entries(units)) {
    const row=el('li',undefined,d.roster), col=el('div',undefined,row);
    el('strong',name,col);const r=reports[unit];
    if(r){const f=decode(r);el('small','총원 '+f.total+' · 열외 '+absent(f)+' · 현재원 '+(f.total-absent(f)),col);}
    el('span',!confirmed.has(unit)?'서버 확인 중':r?'제출 완료':'미제출',row,'pill'+(r&&confirmed.has(unit)?' ok':''));
  }
  d.output.textContent=(complete?'':'[집계 중 · 제출 '+received+'/4]\n')+format(sum,'중대',day,detail);
  d.share.disabled=d.copy.disabled=!complete;
  d.note.textContent=complete?'이 날짜의 보고 4건을 모두 확인했습니다.':'서버에서 같은 날짜의 보고 4건을 확인하면 최종 보고문을 공유할 수 있습니다.';
}
$('login').onsubmit=async e=>{
  e.preventDefault();$('enter').disabled=true;notice('로그인 중입니다.');
  try {await cloud.login($('email').value.trim(),$('password').value);$('password').value='';}
  catch(err){notice(explain(err),true);}
  finally{$('enter').disabled=false;}
};
$('signout').onclick=async()=>{try {await cloud.logout();}catch(e){notice(explain(e),true);}};
function newDay() {
  const now=koreaDay();
  if(today===now)return;
  const wasToday=day===today;today=now;
  if(!access){day=now;title('일일 인원보고','보고 계정');return;}
  if(access.role==='unit')openIndividual();
  else if(wasToday){day=now;openCompany();}
}
setInterval(newDay,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)newDay();});
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
cloud.session(renderUser);
