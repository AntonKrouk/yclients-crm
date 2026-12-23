const $ = s => document.querySelector(s);

// Раньше здесь стояло fetch(p,o).then(r=>r.json()) — без единой проверки ответа, и это
// стоило нам потерянных звонков. Обрыв связи, 401 после протухшей куки, 500 на сервере —
// промис падал молча, а карточка задачи всё равно уезжала с тостом «Отмечено». Админ был
// уверен, что отметил разговор, в базе не появлялось ничего, и задача возвращалась в
// список при следующей перерисовке («обработали, а она снова тут»). Теперь любой не-2xx,
// любой нечитаемый ответ и любой {error} — это исключение с человеческим текстом,
// которое обязан показать вызывающий код.
class ApiError extends Error{
  constructor(msg,status){ super(msg); this.name='ApiError'; this.status=status; }
}
async function api(p,o){
  let r;
  try{ r = await fetch(p,o); }
  catch{ throw new ApiError('нет связи с сервером'); }
  const txt = await r.text().catch(()=>'');
  let data=null, parsed=false;
  if(txt){ try{ data=JSON.parse(txt); parsed=true; }catch{} }
  // сессия кончилась: сервер отдаёт 401 на /api/*, а на остальное — страницу входа
  if(r.status===401 || r.status===403 || (txt && !parsed))
    throw new ApiError('сессия истекла — обновите страницу (F5) и войдите заново', r.status);
  if(!r.ok) throw new ApiError((data&&data.error)||`сервер ответил ${r.status}`, r.status);
  if(data && data.error) throw new ApiError(data.error, r.status);
  return data;
}
// Страховка на всё остальное: загрузчики вкладок ошибку не ловят, и без этого сбой
// выглядел бы как «страница просто не обновилась».
window.addEventListener('unhandledrejection', e=>{
  if(e.reason instanceof ApiError){ toast('Не загрузилось: '+e.reason.message,'bad'); e.preventDefault(); }
});

// Тонкие штриховые иконки вместо эмодзи: наследуют currentColor и не ломают
// типографику. Единый набор — без внешних библиотек.
const svg = d => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  check:    svg('<path d="M3 8.5l3.5 3.5L13 5"/>'),
  clock:    svg('<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>'),
  phoneOff: svg('<path d="M2 2l12 12"/><path d="M5.5 3.2A9 9 0 0 0 3 5.6c-1 1.2.3 3.4 2 5.1s3.9 3 5.1 2a9 9 0 0 0 2.4-2.5"/>'),
  cross:    svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
  ban:      svg('<circle cx="8" cy="8" r="6"/><path d="M3.8 3.8l8.4 8.4"/>'),
  star:     svg('<path d="M8 2l1.8 3.9 4.2.5-3.1 2.9.8 4.2L8 11.5 4.3 13.5l.8-4.2L2 6.4l4.2-.5z"/>'),
  trash:    svg('<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/>'),
  gear:     svg('<circle cx="8" cy="8" r="2.4"/><path d="M8 1.5v1.8M8 12.7v1.8M14.5 8h-1.8M3.3 8H1.5M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3M12.6 12.6l-1.3-1.3M4.7 4.7L3.4 3.4"/>'),
  user:     svg('<circle cx="8" cy="5.5" r="2.6"/><path d="M3 13.5c0-2.5 2.2-4 5-4s5 1.5 5 4"/>'),
  refresh:  svg('<path d="M13.5 8a5.5 5.5 0 1 1-1.8-4.1"/><path d="M13.7 2.5v3.2h-3.2"/>'),
  cal:      svg('<rect x="2.5" y="3.5" width="11" height="10" rx="1"/><path d="M2.5 6.5h11M5.5 2v2.5M10.5 2v2.5"/>'),
  note:     svg('<path d="M3 3.5h10v7l-2.5 2.5H3z"/><path d="M13 10.5h-2.5v2.5"/>'),
  plus:     svg('<path d="M8 3.5v9M3.5 8h9"/>'),
  chev:     svg('<path d="M6 3l5 5-5 5"/>'),
  building: svg('<path d="M3 13.5V4l5-2 5 2v9.5"/><path d="M6.5 13.5v-3h3v3M6 6.5h1M9 6.5h1"/>'),
  plug:     svg('<path d="M6 2v4M10 2v4M4.5 6h7v2a3.5 3.5 0 0 1-7 0z"/><path d="M8 11.5v2.5"/>'),
  spark:    svg('<path d="M8 2.5l1.2 3.3L12.5 7l-3.3 1.2L8 11.5 6.8 8.2 3.5 7l3.3-1.2z"/>'),
  wallet:   svg('<path d="M2 5.5A1.5 1.5 0 0 1 3.5 4h8.2v1.5"/><rect x="2" y="5.5" width="12" height="7" rx="1.5"/><circle cx="11" cy="9" r=".9"/>'),
  cake:     svg('<path d="M2.8 13.5h10.4V9.8a1.8 1.8 0 0 0-1.8-1.8H4.6a1.8 1.8 0 0 0-1.8 1.8z"/><path d="M5.5 5.6V4M8 5.6V3.4M10.5 5.6V4"/><path d="M2.8 10.8c1.15 0 1.15 1 2.3 1s1.15-1 2.3-1 1.15 1 2.3 1 1.15-1 2.3-1"/>'),
  copy:     svg('<rect x="5.5" y="5.5" width="8" height="8" rx="1"/><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2"/>'),
  msg:      svg('<path d="M2.5 3.5h11v8h-6l-3.5 2.5V11.5h-1.5z"/>'),
};

// Текст, набранный админом (заметки, шаблоны), уходит в innerHTML — одна угловая скобка
// в тексте ломала бы вёрстку блока. Экранируем всё, что пришло от человека.
const esc = s => String(s==null?'':s)
  .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

// Копирование в буфер. navigator.clipboard живёт только в защищённом контексте
// (https или localhost) — на всякий случай оставляем старый способ через скрытое поле,
// иначе на http-адресе кнопка молча ничего не делала бы.
async function copyText(text){
  try{
    if(navigator.clipboard && window.isSecureContext){ await navigator.clipboard.writeText(text); return true; }
  }catch{ /* нет прав или отказ пользователя — пробуем запасной путь */ }
  try{
    const ta=document.createElement('textarea');
    ta.value=text; ta.setAttribute('readonly','');
    ta.style.cssText='position:fixed;top:-1000px;opacity:0';
    document.body.appendChild(ta); ta.select();
    const ok=document.execCommand('copy');
    ta.remove();
    return ok;
  }catch{ return false; }
}

// --- Администраторы (кто звонит) ---
let admins = [];
// На «Обзвонах» своё поле «Кто звонит» — там по умолчанию стоит автор списка.
// Берём то поле, которое видит админ прямо сейчас.
const adminSelEl = () => (document.querySelector('#view-calls')?.style.display!=='none'
  ? $('#adminSelCalls') : $('#adminSel'));
const currentAdmin = () => adminSelEl()?.value || localStorage.getItem('admin_name') || '';
// Раньше в журнале у половины звонков стояло безликое «Администратор»: имя подставлялось
// заглушкой, если админ не выбрал себя. Потом стали просить выбрать — но отказ выглядел как
// тост на полторы секунды, кнопка при этом молча не срабатывала, и звонок терялся.
// Теперь спрашиваем модалкой и, получив имя, продолжаем прерванное действие.
let whoResolve=null;
function needAdmin(){
  const a=currentAdmin();
  if(a) return Promise.resolve(a);
  if(!admins.length) return Promise.resolve('Администратор'); // список не заведён — не блокируем работу
  const sel=$('#whoSel');
  sel.innerHTML=admins.map(x=>`<option value="${x.name.replace(/"/g,'&quot;')}">${x.name}</option>`).join('');
  sel.value=localStorage.getItem('admin_name')||admins[0].name;
  $('#whoModal').classList.add('open');
  return new Promise(res=>{ whoResolve=res; });
}
function closeWho(name){
  $('#whoModal').classList.remove('open');
  const res=whoResolve; whoResolve=null;
  if(name){
    localStorage.setItem('admin_name',name);
    for(const s of [$('#adminSel'),$('#adminSelCalls')])
      if(s && [...s.options].some(o=>o.value===name)) s.value=name;
  }
  if(res) res(name||null);
}
$('#whoOk').onclick=()=>closeWho($('#whoSel').value);
$('#whoCancel').onclick=()=>closeWho(null);
$('#whoModal').onclick=e=>{ if(e.target.id==='whoModal') closeWho(null); };
async function loadAdmins(){
  admins = await api('/api/admins');
  const saved=localStorage.getItem('admin_name')||'';
  const opts = admins.length
    ? admins.map(a=>`<option value="${a.name.replace(/"/g,'&quot;')}">${a.name}</option>`).join('')
    : '<option value="">— добавьте админов —</option>';
  // оба поля «Кто звонит» (на «Задачах» и на «Обзвонах») заполняем одинаково
  for(const s of [$('#adminSel'),$('#adminSelCalls')]) s.innerHTML=opts;
  if(admins.length){
    const val = admins.some(a=>a.name===saved) ? saved : admins[0].name;
    $('#adminSel').value=val; $('#adminSelCalls').value=val;
    localStorage.setItem('admin_name', val);
  }
}
function renderAdminList(){
  $('#adminList').innerHTML = admins.length
    ? admins.map(a=>`<div class="admin-row"><span>${a.name}</span><button onclick="removeAdmin(${a.id})">Удалить</button></div>`).join('')
    : '<div class="muted" style="font-size:13px">Пока никого. Добавьте первого администратора ниже.</div>';
}
function openAdminModal(){
  renderAdminList();
  $('#admYcList').innerHTML=''; $('#admImportActions').style.display='none';
  $('#adminModal').classList.add('open');
}
function closeAdminModal(){ $('#adminModal').classList.remove('open'); }
async function addAdmin(){
  const name=$('#adminNewName').value.trim();
  if(!name) return;
  const r=await api('/api/admins',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name})});
  admins=r.admins||[]; $('#adminNewName').value=''; renderAdminList(); await refreshAdminSel();
}
async function removeAdmin(id){
  const r=await api(`/api/admins/${id}`,{method:'DELETE'});
  admins=r.admins||[]; renderAdminList(); await refreshAdminSel();
}
// Сотрудники с ролью «администратор»/«менеджер» из YClients — по обоим филиалам
const ROLE_RU={administrator:'админ',manager:'менеджер'};
async function loadYcAdmins(){
  const box=$('#admYcList'); box.innerHTML='<div class="muted" style="font-size:13px">Загрузка из YClients…</div>';
  try{
    const list=await api('/api/admins/yclients');
    if(!list.length){ box.innerHTML='<div class="muted" style="font-size:13px">YClients не вернул администраторов</div>'; return; }
    box.innerHTML=list.map(a=>`<label class="${a.added?'added':''}">
      <input type="checkbox" value="${a.name.replace(/"/g,'&quot;')}" ${a.added?'disabled':'checked'}>
      <span>${a.name}</span>
      <span class="rl">${ROLE_RU[a.role]||a.role} · ${a.branches.join(', ')}${a.added?' · уже в списке':''}</span>
    </label>`).join('');
    $('#admImportActions').style.display = list.some(a=>!a.added) ? 'flex' : 'none';
  }catch(e){ box.innerHTML=`<div class="muted" style="font-size:13px">Ошибка: ${e.message}</div>`; }
}
async function importYcAdmins(){
  const names=[...$('#admYcList').querySelectorAll('input:checked:not(:disabled)')].map(i=>i.value);
  if(!names.length){ toast('Никто не отмечен'); return; }
  const r=await api('/api/admins/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({names})});
  admins=r.admins||[]; renderAdminList(); await refreshAdminSel(); await loadYcAdmins();
  toast(`Добавлено: ${names.length}`);
}
// Селектов «кто звонит» два — на «Задачах» и на «Обзвонах». Держим их одинаковыми,
// чтобы админ выбрал себя один раз и звонки с обеих вкладок писались на него.
async function refreshAdminSel(){
  const opts = admins.length ? admins.map(a=>`<option value="${a.name.replace(/"/g,'&quot;')}">${a.name}</option>`).join('') : '<option value="">— добавьте админов —</option>';
  const sel=$('#adminSel'), cur=sel.value;
  for(const s of [sel,$('#adminSelCalls')]) s.innerHTML=opts;
  if(admins.some(a=>a.name===cur)) sel.value=cur; else if(admins.length){ sel.value=admins[0].name; localStorage.setItem('admin_name',sel.value); }
  $('#adminSelCalls').value = sel.value;
}
$('#adminSelCalls').onchange = e => { $('#adminSel').value = e.target.value; $('#adminSel').dispatchEvent(new Event('change')); };

// --- Филиалы ---
let currentBranch = '';
function bp(url){ return currentBranch ? url + (url.includes('?')?'&':'?') + 'branch=' + encodeURIComponent(currentBranch) : url; }
const branchTag = b => b ? `<span class="branch-tag">${b}</span>` : '';
async function loadBranches(){
  const list = await api('/api/branches');
  const sel = $('#branchSel');
  if(!Array.isArray(list) || list.length <= 1){ sel.style.display='none'; return; }
  sel.style.display='';
  sel.innerHTML = '<option value="">Все филиалы</option>' + list.map(b=>`<option value="${b.branch}">${b.branch} · ${b.clients}</option>`).join('');
  sel.value = currentBranch;
  sel.onchange = ()=>{ currentBranch = sel.value; reloadCurrentView(); };
  // тот же выбор кнопками — в шапке «Салона»
  branchNames = list.map(b=>b.branch);
  slRenderBranch();
}
let branchNames=[];
function reloadCurrentView(){
  const v = document.querySelector('.tab.active')?.dataset.view;
  if(v==='salon') loadSalon();
  else if(v==='calls') loadCalls();
  else if(v==='overview') loadOverview();
  else if(v==='gifts') loadGifts();
  else if(v==='clients') loadClients($('#clientSearch').value);
  else if(v==='segments'){ segLoaded=false; loadSegments(); }
  else loadTasks();
}
// --- Тихое обновление ---------------------------------------------------------
// Две точки (Басков и Мытнинская) работают в одной базе, но страница сама не
// перерисовывалась: закрытая соседом задача висела до F5, а его звонок не появлялся
// в журнале обзора. Раз в 45 сек тихо перезагружаем активную вкладку — только «живые»
// (задачи и обзор). Конструктор, ручные списки и ДР не трогаем: там выборка строится долго,
// а перерисовка сбила бы работу.
// Обновление отменяется, если админ занят: открыта карточка клиента или модалка либо
// курсор стоит в поле. Раньше отменяли и при любом набранном тексте в заметке — иначе
// перерисовка стирала её. Теперь заметка живёт черновиком на сервере (saveDraft) и
// возвращается в поле после перерисовки, так что блокировать обновление незачем.
const SILENT_REFRESH_MS = 45000;
function silentBusy(){
  if(document.hidden) return true;
  if($('#drawer').classList.contains('open')) return true;
  if(document.querySelector('.modal-overlay.open')) return true;
  const el = document.activeElement;
  return !!(el && ['INPUT','TEXTAREA','SELECT'].includes(el.tagName));
}
// О сбое фонового обновления сообщаем ОДИН раз, а не каждые 45 секунд: иначе при
// упавшей связи админ получил бы бесконечную ленту красных сообщений и перестал бы
// их читать — а именно они и должны его останавливать при потере звонка.
let silentFailed=false;
function silentRefresh(){
  if(silentBusy()) return;
  const v = document.querySelector('.tab.active')?.dataset.view;
  let p=null;
  if(v==='tasks') p=loadTasks();
  else if(v==='calls') p=loadCalls(false);  // без перерисовки списков: свернуло бы раскрытый блок
  else if(v==='overview') p=loadOverview(); // внутри сам обновит журнал звонков
  else if(v==='gifts') p=loadGifts();
  if(!p) return;
  p.then(()=>{ silentFailed=false; })
   .catch(e=>{ if(!silentFailed){ silentFailed=true;
     toast('Данные не обновляются: '+(e.message||'нет связи'),'bad'); } });
}
setInterval(silentRefresh, SILENT_REFRESH_MS);
// вернулись на вкладку браузера — показываем свежее, не дожидаясь тика
document.addEventListener('visibilitychange', ()=>{ if(!document.hidden) silentRefresh(); });

const rub = n => Math.round(n||0).toLocaleString('ru-RU') + ' ₽';
// «1 клиент / 2 клиента / 5 клиентов»
const plural = (n,one,few,many) => { const a=Math.abs(n)%100, b=a%10;
  return n+' '+(a>10&&a<20?many:b===1?one:b>=2&&b<=4?few:many); };
// настоящая сумма трат: из карточки YClients (с депозитами), иначе по визитам
const realSpentOf = (c,s) => c.yc_spent!=null ? c.yc_spent : s.total_spent;
const depTag = bal => !bal ? '' : bal>0
  ? ` <span class="dep-tag" title="Остаток депозита">депозит ${rub(bal)}</span>`
  : ` <span class="dep-tag debt" title="Долг (баланс в минусе)">долг ${rub(bal)}</span>`;
// персональная скидка из карточки YClients
const discTag = d => !d ? '' : ` <span class="disc-tag" title="Персональная скидка">−${d}%</span>`;
const fmtDate = d => d ? new Date(d).toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:'2-digit'}) : '—';
const fmtDT = d => d ? new Date(d).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : '—';
const daysAgoTxt = d => { if(!d) return '—'; const n=Math.round((Date.now()-new Date(d))/864e5); return n<=0?'сегодня':`${n} дн. назад`; };

// kind='bad' — сообщение о сбое: красное и висит дольше, чтобы его успели прочитать
let toastTimer=null;
function toast(msg,kind){
  const t=$('#toast'); t.textContent=msg;
  t.className='toast show'+(kind?' '+kind:'');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>t.classList.remove('show'), kind==='bad'?5000:1800);
}

// --- Боковое меню ---
// Навигация стоит слева колонкой. На телефоне колонка уезжает за край экрана и
// выдвигается бургером из верхней панели; открытое меню блокирует прокрутку страницы
// и закрывается затемнением, Escape'ом или выбором вкладки.
function setNav(open){
  $('#nav').classList.toggle('open',open);
  $('#navBackdrop').classList.toggle('open',open);
  $('#navBtn').classList.toggle('on',open);
  $('#navBtn').setAttribute('aria-expanded',open?'true':'false');
  document.body.classList.toggle('nav-open',open);
}
$('#navBtn').onclick=()=>setNav(!$('#nav').classList.contains('open'));
$('#navBackdrop').onclick=()=>setNav(false);
document.addEventListener('keydown',e=>{ if(e.key==='Escape' && $('#nav').classList.contains('open')) setNav(false); });

// --- Вкладки ---
document.querySelectorAll('.tab').forEach(t=>t.onclick=()=>{
  document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));
  t.classList.add('active');
  setNav(false);                              // на телефоне меню закрывается само
  $('#topbarView').textContent=t.textContent; // в свёрнутом виде видно, где мы находимся
  const v=t.dataset.view;
  ['salon','tasks','calls','overview','clients','vip','deposit','bday','gifts','scripts','analytics','segments','vitrina'].forEach(name=>$('#view-'+name).style.display = name===v?'':'none');
  if(v==='salon') loadSalon();
  if(v==='tasks') loadTasks();
  if(v==='calls') loadCalls();
  if(v==='overview'){ ovLiveAnim=true; loadOverview(); }
  if(v==='clients') loadClients();
  if(v==='vip') loadList('vip');
  if(v==='deposit') loadList('deposit');
  if(v==='bday') loadBday();
  if(v==='gifts') loadGifts();
  if(v==='scripts') loadScripts();
  if(v==='analytics') loadAnalytics();
  if(v==='segments') loadSegments();
  if(v==='vitrina') loadVitrina();
});

// --- Режим (demo/live) ---
async function refreshMode(){
  const h = await api('/api/health');
  const el=$('#mode');
  if(h.mode==='live'){el.textContent='LIVE';el.classList.add('live');$('#connectBtn').style.display='none';}
  else {el.textContent='ДЕМО-режим';el.classList.remove('live');$('#connectBtn').style.display='';}
}
refreshMode();

// --- Вход в YClients ---
function openLogin(){$('#loginModal').classList.add('open');$('#loginError').textContent='';$('#ycLogin').focus();}
function closeLogin(){$('#loginModal').classList.remove('open');}
$('#connectBtn').onclick=openLogin;
$('#loginModal').onclick=e=>{if(e.target.id==='loginModal')closeLogin();};
$('#loginSubmit').onclick=async ()=>{
  const login=$('#ycLogin').value.trim(), password=$('#ycPassword').value;
  const err=$('#loginError'); err.textContent='';
  if(!login||!password){err.textContent='Введите логин и пароль';return;}
  const b=$('#loginSubmit');b.textContent='Вход…';b.disabled=true;
  try{
    const r=await fetch('/api/yclients/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login,password})});
    const j=await r.json();
    if(!r.ok){err.textContent=j.error||'Не удалось войти';}
    else{
      $('#ycPassword').value='';
      closeLogin();
      toast(`Подключено к YClients: ${j.sync.clients} клиентов, ${j.sync.tasks} задач`);
      await refreshMode(); loadTasks();
    }
  }catch(e){err.textContent='Ошибка сети';}
  b.textContent='Войти и синхронизировать';b.disabled=false;
};

// --- ЗАДАЧИ ---
const q1 = s => String(s||'').replace(/\\/g,'\\\\').replace(/'/g,"\\'"); // имя внутри onclick='…'
// «2026-08-11 19:00» → « в 19:00»; если время не назначено — просто «сегодня»
const cbTime = due => (String(due||'').split(' ')[1] ? ` в ${String(due).split(' ')[1]}` : ' сегодня');
const RES = [
  {k:'booked',   t:ICON.check+'Записать',    cls:'booked'},
  {k:'callback', t:ICON.clock+'Перезвонить', cls:'callback'},
  {k:'no_answer',t:ICON.phoneOff+'Не ответил', cls:''},
  {k:'refused',  t:ICON.cross+'Отказ',       cls:'refused'},
];
// В списках обзвона зовут не только записаться: на мероприятие, мастер-класс, показ —
// там результат «согласился прийти», записи в YClients при этом нет.
const RES_LIST = [
  RES[0],
  {k:'coming',   t:ICON.check+'Придёт',      cls:'booked'},
  ...RES.slice(1),
];
// Раздел «New» — новому клиенту пишут или звонят на следующий день после первого визита.
// Кнопки те же, что в обзвоне (не хватало «Не ответил» — человек молчит, а карточку некуда
// деть), плюс «Написал» во всю ширину: закрывает карточку, когда ответ получен и записи нет.
const RES_NEW = [
  ...RES,
  {k:'written',  t:ICON.msg+'Написал',       cls:'wide'},
];
// «Поздравить с ДР» — та же работа «написать», только кнопка закрытия называется иначе.
const RES_BDAY = [
  ...RES,
  {k:'written',  t:ICON.msg+'Поздравил',     cls:'wide'},
];

function taskVisitLabel(visit, time=false) {
  const format = {day:'numeric',month:'short',timeZone:'Europe/Moscow'};
  if(time) Object.assign(format,{hour:'2-digit',minute:'2-digit'});
  return [new Date(visit.date).toLocaleString('ru-RU',format),visit.branch].filter(Boolean).map(esc).join(' · ');
}

async function skipContact(button,id) {
  if(!confirm('Закрыть задачу без звонка и сообщения? История контактов сохранится.')) return;
  button.disabled=true;
  try {
    await api('/api/tasks/'+id+'/skip-contact',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({due_date:button.dataset.due})});
    toast('Задача закрыта без звонка');
    await loadTasks();
  } catch(e) { actFailed(e,button); }
}

// Одна карточка задачи. Отличаются только набор кнопок и подпись поля заметки:
// в «New» админ пишет сообщение, в остальных разделах — звонит.
function taskCard(t, res, write){
  const note = write ? 'Заметка о переписке…' : 'Заметка о звонке…';
  const followup = !!t.callback_at;
  const changed = followup && (t.visited_since || t.next_visit);
  const due = t.callback_at || '';
  const late = followup && t.status==='open';
  const when = late ? ' · срок прошёл '+due.slice(0,10).split('-').reverse().join('.')+(due.slice(10)||'') : cbTime(due);
  const message = write || t.last_result==='refused';
  const reason = followup && t.type!=='manual'
    ? (changed ? 'Проверьте, нужен ли повторный контакт.' : 'Контакт перенесён администратором.')
    : t.reason;
  return `
    <div class="task${t.callback_at?' callback-today':''}" data-id="${t.id}">
      <div class="left">
        <span class="type-badge t-${t.type}">${followup && t.type!=='manual' ? 'Повторный контакт' : esc(t.type_label)}</span>
        ${followup?`<span class="cb-badge">${ICON.clock}${message?'написать':'перезвонить'}${esc(when)}</span>`:''}
        <div class="tname" onclick="openClient(${t.client_id})">${esc(t.name||'Без имени')}${branchTag(t.branch)}</div>
        <div class="tmeta"><span class="phone">${esc(t.phone||'—')}</span> · визитов: ${t.visits_count||0}${t.favorite_staff?` · мастер: ${esc(t.favorite_staff)}`:''}</div>
        ${followup && t.visited_since?`<div class="task-visit">${t.unmarked_visit?'Визит без отметки о посещении':'Уже был в салоне'} · ${taskVisitLabel(t.visited_since)}</div>`:''}
        ${t.next_visit?`<div class="task-visit">Уже записан · ${taskVisitLabel(t.next_visit,true)}</div>`:''}
        <div class="treason">${esc(reason)}</div>
        ${changed?`<button class="task-skip" type="button" data-due="${esc(due)}" onclick="skipContact(this,${t.id})">Закрыть без звонка</button>`:''}
      </div>
      <div class="actions">
        <div class="res-row">
          ${res.map(r=>`<button class="res ${r.cls}" onclick="${r.k==='booked'
              ? `openBooking({client_id:${t.client_id},name:'${q1(t.name)}',task_id:${t.id},noteEl:'#note-${t.id}'})`
              : `act(${t.id},'${r.k}',this,${write?'true':'false'})`}">${r.t}</button>`).join('')}
        </div>
        <textarea placeholder="${note}" id="note-${t.id}"
          oninput="saveDraft('/api/tasks/${t.id}/note',this)"
          onblur="saveDraft('/api/tasks/${t.id}/note',this,true)">${esc(t.draft_note||'')}</textarea>
      </div>
    </div>`;
}

async function loadTasks(){
  await api('/api/tasks/reopen-due',{method:'POST'});
  const tasks = await api(bp('/api/tasks?status=open'));
  const counts = {};
  // Перенос остаётся тем же заданием в журнале. В плане дня у него свой повод.
  const category = t => t.callback_at && t.type!=='manual' ? 'followup' : t.type;
  tasks.forEach(t=>counts[category(t)]=(counts[category(t)]||0)+1);
  const KL={new_client:'New — первый визит',rebook:'Пора записать',no_show:'Не пришёл',reactivation:'Реактивация'};
  if(counts.followup) KL.followup='Повторные контакты';
  if(counts.bday_congrats) KL.bday_congrats='Поздравить с ДР';
  if(counts.deep_sleep) KL.deep_sleep='Deep Sleep';   // плитка только когда спящие есть
  if(counts.manual) KL.manual='Добавлены вручную';   // плитку показываем, только если такие задачи есть
  $('#taskKpis').innerHTML = Object.entries(KL).map(([k,l])=>
    `<div class="card kpi"><div class="n">${counts[k]||0}</div><div class="l">${l}</div></div>`).join('');

  // Новички и именинники — работа «написать», не «позвонить». Отдельными блоками сверху,
  // иначе на общем фоне обзвона теряются.
  const newbies = tasks.filter(t=>category(t)==='new_client');
  const bdays   = tasks.filter(t=>category(t)==='bday_congrats');
  const deep    = tasks.filter(t=>category(t)==='deep_sleep');
  const rest    = tasks.filter(t=>!['new_client','deep_sleep','bday_congrats'].includes(category(t)));
  $('#newSection').style.display = newbies.length ? '' : 'none';
  $('#newList').innerHTML = newbies.map(t=>taskCard(t,RES_NEW,true)).join('');
  $('#bdaySection').style.display = bdays.length ? '' : 'none';
  $('#bdayList').innerHTML = bdays.map(t=>taskCard(t,RES_BDAY,true)).join('');

  // Спящие живут отдельным блоком внизу: работа та же (позвонить и записать), но повод
  // холодный, и мешать их с дневной нормой нельзя — иначе непонятно, что обязательно, а что нет.
  $('#deepSection').style.display = deep.length ? '' : 'none';
  $('#deepList').innerHTML = deep.map(t=>taskCard(t,RES,false)).join('');

  // Пустой список объясняем: раньше «задач нет» читалось как поломка, хотя движок просто
  // не нашёл кого звать. Показываем, сколько человек ждёт перезвона и когда ближайший.
  const list=$('#taskList');
  list.innerHTML = rest.length
    ? rest.map(t=>t.type==='new_client'?taskCard(t,RES_NEW,true):t.type==='bday_congrats'?taskCard(t,RES_BDAY,true):taskCard(t,RES,false)).join('')
    : `<div class="empty">${await emptyTasksHint(deep.length)}</div>`;
  if(GLASS) await glassTasks(counts, KL, newbies.length + bdays.length, rest.length, deep.length);
}

// Текст для пустого списка задач. Отложенные задачи на дашборде не видны до самого дня
// перезвона, и из-за этого пустой экран выглядел сбоем выгрузки (случай 16.09.2026 по
// Баскову: 16 задач лежали отложенными на 17.09 и позже, а админ видел пустоту).
async function emptyTasksHint(deepCount){
  const base='На сегодня задач нет — всё обзвонено.';
  const tail = deepCount ? ' Ниже — Deep Sleep, если есть время.' : '';
  let snoozed=[];
  try{ snoozed = await api(bp('/api/tasks?status=snoozed')) || []; }catch{ return base+tail; }
  // Отложенные на сегодня дашборд и так показывает в общем списке — считаем только те,
  // что лежат дальше по календарю и потому не видны нигде.
  const today = new Date().toLocaleDateString('sv-SE');   // YYYY-MM-DD в местном времени
  const later = snoozed.filter(t=>(t.due_date||'').slice(0,10) > today);
  if(!later.length) return base+tail;
  const next = later.map(t=>t.due_date).sort()[0];
  return `${base} Ждут перезвона: ${later.length}, ближайший — ${dateLabel(next)}.`+tail;
}

// Черновик заметки живёт на сервере: админ печатает, отвлекается на другую вкладку или
// клиента — текст ждёт его на месте, а не пропадает вместе с перерисовкой списка.
// Пишем с задержкой, чтобы не слать запрос на каждую букву; при уходе из поля — сразу.
const draftTimers=new Map();
function putDraft(url,text,keepalive){
  return fetch(url,{method:'PATCH',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({note:text}),keepalive:!!keepalive}).catch(()=>{});
}
function saveDraft(url,el,now){
  clearTimeout(draftTimers.get(url)?.t);
  const send=()=>{ draftTimers.delete(url); putDraft(url,el.value); };
  if(now) send();
  else draftTimers.set(url,{t:setTimeout(send,700),el});   // el в замыкании: переживает перерисовку
}
// Закрывает вкладку браузера или сворачивает окно — дописываем недосохранённое сразу,
// не дожидаясь задержки (keepalive позволяет запросу уйти уже при выгрузке страницы)
function flushDrafts(){
  for(const [url,d] of draftTimers){ clearTimeout(d.t); putDraft(url,d.el.value,true); }
  draftTimers.clear();
}
window.addEventListener('pagehide',flushDrafts);
document.addEventListener('visibilitychange',()=>{ if(document.hidden) flushDrafts(); });

// --- ЗАПИСЬ К МАСТЕРУ (создаёт настоящую запись в YClients) ---
// ctx: {client_id, name, task_id | member_id, list_id, noteEl} — откуда пришли и куда вернуть результат
let bookCtx = null;
// За один визит клиент нередко идёт к нескольким мастерам сразу (маникюр и педикюр
// параллельно, стрижка плюс окрашивание). В YClients каждая такая услуга — ОТДЕЛЬНАЯ
// запись со своим мастером и временем, поэтому форма собирает несколько строк и создаёт
// столько же записей. Больше четырёх за один визит в салоне не делают.
const BOOK_MAX_ROWS = 4;
let bookRows = [];   // [{uid, staffAll, serviceAll, staffPicked, servicePicked}]
let bookUid = 0;

// ctx из задачи/списка: client_id, name. Из «Салона» (запись в свободное окно) ещё:
//  from_salon — не звонок админа; pick — клиента выбирают в форме; who — кто записывает;
//  prefill {company_id, staff_id, day, from, to} — салон, мастер, дата и время окна; title, onDone.
function openBooking(ctx){
  bookCtx = ctx;
  $('#bookWho').textContent = ctx.title
    ? `${ctx.name?ctx.name+' · ':''}${ctx.title}. Запись создастся прямо в YClients.`
    : `${ctx.name||'Клиент'} — запись создастся прямо в YClients, в филиале клиента.`;
  $('#bookError').textContent='';
  $('#bookComment').value='';
  bookClientReset(Boolean(ctx.pick));
  // «уже создана — просто отметить» — это про звонок админа; у записи из окна звонка нет
  $('#bookJustMark').style.display = ctx.from_salon ? 'none' : '';
  // Филиалы обнуляем ДО создания строки: иначе строка успевала запросить мастеров ещё
  // по салону предыдущего клиента, и два ответа гонялись, кто запишется последним.
  bookBranches=[]; bookHomeCid='';
  $('#bookRows').innerHTML=''; bookRows=[];
  addBookRow();                    // одна строка есть всегда
  $('#bookSubmit').disabled=false; $('#bookSubmit').textContent='Записать в YClients';
  $('#bookModal').classList.add('open');
  loadBookBranches();   // филиалы, следом мастера выбранного салона
}
function closeBooking(){ $('#bookModal').classList.remove('open'); bookCtx=null; }
const bookErr = m => { $('#bookError').textContent = m || ''; };

// Мастера и услуги — комбобоксы: список подсказок плюс ручной ввод, так быстрее.
// В поле лежит НАЗВАНИЕ, id ищем сопоставлением (id в value спрятать нельзя — datalist
// показывает пользователю именно value).
const norm = s => String(s||'').trim().toLowerCase();
// Салон выбирается в КАЖДОЙ строке: клиент может попросить одну услугу в Баскове, а
// другую на Мытнинской, да и просто перепутать салон в одной строке проще, чем заметить
// это в общей шапке формы. Список филиалов тянем один раз на всю форму.
let bookBranches=[], bookHomeCid='';
const fld       = (row,name) => $(`#bk${name}-${row.uid}`);
const bookCid   = row => fld(row,'Br').value || '';
// клиента в форме из «Салона» может ещё не быть — тогда мастеров и время ищем просто по салону
const bookQ = (row,extra='') => [bookCtx.client_id?`client_id=${bookCtx.client_id}`:'',
  bookCid(row)?`company_id=${bookCid(row)}`:''].filter(Boolean).join('&')+extra;
// подстановка из окна мастера — только в первую строку формы
const bookPre = row => bookRows[0]===row ? bookCtx?.prefill || null : null;
const staffId   = row => row.staffAll.find(s=>norm(s.name)===norm(fld(row,'Staff').value))?.id || '';
const serviceOf = row => row.serviceAll.find(s=>norm(s.title)===norm(fld(row,'Svc').value)) || null;

function addBookRow(){
  if(bookRows.length>=BOOK_MAX_ROWS) return null;
  const row={uid:++bookUid, staffAll:[], serviceAll:[], staffPicked:'', servicePicked:''};
  bookRows.push(row);
  const box=document.createElement('div');
  box.className='book-item'; box.dataset.uid=row.uid;
  box.innerHTML=`
    <div class="book-item-hd"><span class="book-item-n"></span>
      <button type="button" class="book-item-x" title="Убрать эту запись">✕</button></div>
    <label class="fld">Салон<select id="bkBr-${row.uid}"></select></label>
    <label class="fld">Мастер
      <input type="text" id="bkStaff-${row.uid}" list="bkStaffList-${row.uid}" autocomplete="off"
        placeholder="Введите имя или выберите из списка">
      <datalist id="bkStaffList-${row.uid}"></datalist></label>
    <label class="fld">Услуга
      <input type="text" id="bkSvc-${row.uid}" list="bkSvcList-${row.uid}" autocomplete="off" disabled
        placeholder="Сначала выберите мастера">
      <datalist id="bkSvcList-${row.uid}"></datalist></label>
    <div class="book-row">
      <label class="fld">Дата<select id="bkDate-${row.uid}" disabled><option value="">—</option></select></label>
      <label class="fld">Время<select id="bkTime-${row.uid}" disabled><option value="">—</option></select></label>
    </div>`;
  $('#bookRows').appendChild(box);
  // Комбобоксы реагируют и на выбор из списка, и на дописанный вручную текст: как только
  // введённое совпало с мастером (услугой), подтягиваем следующий шаг. Пока совпадения
  // нет — молчим, чтобы не дёргать YClients на каждую букву.
  fld(row,'Staff').oninput = () => {
    const id=staffId(row);
    if(String(id)===String(row.staffPicked)) return;
    row.staffPicked=id; row.servicePicked='';
    if(id) loadBookServices(row);
  };
  fld(row,'Svc').oninput = () => {
    const id=serviceOf(row)?.id||'';
    if(String(id)===String(row.servicePicked)) return;
    row.servicePicked=id;
    if(id) loadBookDates(row);
  };
  fld(row,'Date').onchange = () => loadBookTimes(row);
  // сменили салон в строке — мастера там другие, строку начинаем заново
  fld(row,'Br').onchange = () => { row.staffPicked=''; row.servicePicked=''; loadBookStaff(row); };
  box.querySelector('.book-item-x').onclick = () => removeBookRow(row.uid);
  renumberBookRows();
  // филиалы уже загружены (добавили строку в открытой форме) — заполняем сразу;
  // иначе это сделает loadBookBranches, когда список приедет
  if(bookCtx && bookBranches.length){ fillBookBranches(row); loadBookStaff(row); }
  return row;
}
// Салон по умолчанию: тот же, что в предыдущей строке (к двум мастерам ходят в один
// салон), а для первой строки — «родной» салон клиента.
function fillBookBranches(row){
  const sel=fld(row,'Br');
  sel.innerHTML=bookBranches.map(b=>`<option value="${b.company_id}">${esc(b.branch)}</option>`).join('');
  const prev=bookRows[bookRows.indexOf(row)-1];
  const def=(prev && bookCid(prev)) || bookHomeCid;
  if(def && [...sel.options].some(o=>o.value===String(def))) sel.value=String(def);
  // один филиал — выбирать не из чего, поле прячем
  sel.closest('.fld').style.display = bookBranches.length<2 ? 'none' : '';
}
function removeBookRow(uid){
  if(bookRows.length<=1) return;      // последнюю строку убрать нельзя — это и есть запись
  bookRows=bookRows.filter(r=>r.uid!==uid);
  $(`#bookRows .book-item[data-uid="${uid}"]`)?.remove();
  renumberBookRows(); bookErr('');
}
// Пока строка одна, форма выглядит ровно как раньше: без номера и без крестика.
function renumberBookRows(){
  const many=bookRows.length>1;
  bookRows.forEach((r,i)=>{
    const box=$(`#bookRows .book-item[data-uid="${r.uid}"]`);
    box.querySelector('.book-item-n').textContent = many?`Запись ${i+1}`:'';
    box.querySelector('.book-item-x').style.display = many?'':'none';
  });
  const add=$('#bookAdd');
  add.style.display = bookRows.length>=BOOK_MAX_ROWS ? 'none' : '';
  add.textContent = many ? '+ Ещё мастер' : '+ Записать ещё к одному мастеру';
}

// Салон записи: по умолчанию тот, где числится клиент, но админ может выбрать соседний —
// клиент нередко просит записать его туда, где удобнее в этот раз.
async function loadBookBranches(){
  const r = await api(`/api/booking/context?client_id=${bookCtx.client_id||''}`).catch(()=>null);
  bookBranches = r?.branches || [];
  // «родной» салон клиента; запись в окно — всегда в салон этого окна
  bookHomeCid = bookCtx?.prefill?.company_id ? String(bookCtx.prefill.company_id)
    : r?.company_id ? String(r.company_id) : '';
  for(const row of bookRows){ fillBookBranches(row); await loadBookStaff(row); }
}
async function loadBookStaff(row){
  const inp=fld(row,'Staff'), dl=$(`#bkStaffList-${row.uid}`);
  inp.value=''; inp.placeholder='Загрузка…'; dl.innerHTML=''; row.staffAll=[];
  try{
    const list = await api(`/api/booking/staff?${bookQ(row)}`);
    row.staffAll=list;
    if(!list.length){ inp.placeholder='Нет мастеров, доступных к записи'; return; }
    // «любимого» мастера клиента поднимаем наверх и подставляем сразу
    list.sort((a,b)=> (b.favorite?1:0)-(a.favorite?1:0));
    dl.innerHTML=list.map(s=>
      `<option value="${esc(s.name)}" label="${s.favorite?'★ ':''}${esc(s.specialization||'')}"></option>`).join('');
    inp.placeholder='Введите имя или выберите из списка';
    // запись в окно — мастер этого окна; иначе любимый мастер клиента, и только в первую строку:
    // во второй ждут ДРУГОГО мастера, иначе админ каждый раз стирал бы подставленное имя
    const pre=bookPre(row), pick=pre && list.find(s=>String(s.id)===String(pre.staff_id));
    if(pick){ inp.value=pick.name; row.staffPicked=pick.id; loadBookServices(row); }
    else if(list[0]?.favorite && bookRows[0]===row){ inp.value=list[0].name; row.staffPicked=list[0].id; loadBookServices(row); }
  }catch(e){ inp.placeholder='Ошибка загрузки'; bookErr(e.message); }
}
async function loadBookServices(row){
  const staff=staffId(row), inp=fld(row,'Svc'), dl=$(`#bkSvcList-${row.uid}`);
  const dsel=fld(row,'Date'), tsel=fld(row,'Time');
  dsel.disabled=true; dsel.innerHTML='<option value="">—</option>';
  tsel.disabled=true; tsel.innerHTML='<option value="">—</option>';
  inp.value=''; dl.innerHTML=''; row.serviceAll=[];
  if(!staff){ inp.disabled=true; inp.placeholder='Сначала выберите мастера'; return; }
  inp.disabled=true; inp.placeholder='Загрузка…'; bookErr('');
  try{
    const list = await api(`/api/booking/services?${bookQ(row,`&staff_id=${staff}`)}`);
    row.serviceAll=list;
    if(!list.length){ inp.placeholder='У мастера нет услуг для записи'; return; }
    list.sort((a,b)=> (b.favorite?1:0)-(a.favorite?1:0));
    dl.innerHTML=list.map(s=>{
      const price = s.price_min ? `${rub(s.price_min)}${s.price_max&&s.price_max!==s.price_min?'–'+rub(s.price_max):''}` : '';
      const len = s.seance_length ? ` · ${Math.round(s.seance_length/60)} мин` : '';
      return `<option value="${esc(s.title)}" label="${s.favorite?'★ ':''}${price}${len}"></option>`;
    }).join('');
    inp.disabled=false; inp.placeholder='Введите название или выберите из списка';
    if(list[0]?.favorite && bookRows[0]===row){ inp.value=list[0].title; row.servicePicked=list[0].id; loadBookDates(row); }
  }catch(e){ inp.placeholder='Ошибка загрузки'; bookErr(e.message); }
}
async function loadBookDates(row){
  const staff=staffId(row), svc=serviceOf(row)?.id||'', sel=fld(row,'Date'), tsel=fld(row,'Time');
  tsel.disabled=true; tsel.innerHTML='<option value="">—</option>';
  if(!staff||!svc){ sel.disabled=true; sel.innerHTML='<option value="">—</option>'; return; }
  sel.disabled=true; sel.innerHTML='<option value="">Загрузка…</option>'; bookErr('');
  try{
    const r = await api(`/api/booking/dates?${bookQ(row,`&staff_id=${staff}&service_ids=${svc}`)}`);
    const dates=r.dates||[];
    if(!dates.length){ sel.innerHTML='<option value="">У мастера нет свободных дней</option>'; return; }
    sel.innerHTML='<option value="">— выберите дату —</option>'+dates.map(d=>{
      const dt=new Date(d+'T12:00:00');
      return `<option value="${d}">${dt.toLocaleDateString('ru-RU',{day:'2-digit',month:'long',weekday:'short'})}</option>`;
    }).join('');
    sel.disabled=false;
    // К нескольким мастерам клиент идёт в ОДИН день — подставляем дату из соседней строки,
    // если этот мастер в неё работает. Не работает — админ выберет свою, строки независимы.
    const other = bookRows.filter(r2=>r2!==row).map(r2=>fld(r2,'Date').value).find(Boolean);
    const want = bookPre(row)?.day || other;   // запись в окно — день окна
    if(want && dates.includes(want)){ sel.value=want; loadBookTimes(row); }
  }catch(e){ sel.innerHTML='<option value="">Ошибка загрузки</option>'; bookErr(e.message); }
}
async function loadBookTimes(row){
  const staff=staffId(row), svc=serviceOf(row)?.id||'', date=fld(row,'Date').value, sel=fld(row,'Time');
  if(!staff||!svc||!date){ sel.disabled=true; sel.innerHTML='<option value="">—</option>'; return; }
  sel.disabled=true; sel.innerHTML='<option value="">Загрузка…</option>'; bookErr('');
  try{
    const list = await api(`/api/booking/times?${bookQ(row,`&staff_id=${staff}&date=${date}&service_ids=${svc}`)}`);
    if(!list.length){ sel.innerHTML='<option value="">Свободных окон нет</option>'; return; }
    sel.innerHTML='<option value="">— выберите время —</option>'+list.map(t=>
      `<option value="${t.datetime}" data-len="${t.seance_length||0}">${t.time}</option>`).join('');
    sel.disabled=false;
    // запись в окно — первое время, которое YClients даёт внутри этого окна; не влезает — выберут сами
    const pre=bookPre(row);
    if(pre && date===pre.day){
      const hm=s=>String(s).padStart(5,'0');   // «9:00» → «09:00», иначе строки сравнивались бы криво
      const hit=list.find(t=>hm(t.time)>=pre.from && hm(t.time)<pre.to);
      if(hit) sel.value=hit.datetime;
    }
  }catch(e){ sel.innerHTML='<option value="">Ошибка загрузки</option>'; bookErr(e.message); }
}
// ── Клиент в форме записи из «Салона» ──
// Управляющая уже договорилась с человеком — ищем его в базе по имени или телефону. Не нашёлся
// (новенький) — «Новый клиент»: имя и телефон, YClients заведёт карточку сам.
let bookClientTimer=null;
function bookClientReset(show){
  $('#bookClient').style.display=show?'':'none';
  $('#bookClientQ').value=''; $('#bookClientRes').innerHTML='';
  $('#bookNew').style.display='none'; $('#bookNewName').value=''; $('#bookNewPhone').value='';
  if(bookCtx) bookCtx.isNew=false;
}
$('#bookClientQ').oninput=()=>{
  // начали печатать заново — прежний выбор снимаем, иначе запишем не того человека
  if(bookCtx){ bookCtx.client_id=null; bookCtx.name=''; bookCtx.isNew=false; }
  $('#bookNew').style.display='none';
  clearTimeout(bookClientTimer);
  bookClientTimer=setTimeout(bookClientSearch,250);
};
async function bookClientSearch(){
  const q=$('#bookClientQ').value.trim(), box=$('#bookClientRes');
  if(q.length<2){ box.innerHTML=''; return; }
  let list=[];
  try{ list=await api('/api/client-search?q='+encodeURIComponent(q)); }catch(e){ box.innerHTML=`<div class="muted">${esc(e.message)}</div>`; return; }
  if($('#bookClientQ').value.trim()!==q) return;   // пока ждали, напечатали дальше
  box.innerHTML=list.slice(0,8).map(c=>`<button type="button" class="book-pick" data-pick="${c.id}" data-name="${esc(c.name)}">
      <b>${esc(c.name)}</b><span>${esc(c.phone||'')}${c.branches?.length?' · '+esc(c.branches.join(', ')):''} · визитов ${c.visits||0}</span></button>`).join('')
    +`<button type="button" class="book-pick new" data-new="1">+ Новый клиент${list.length?' — его нет в списке':''}</button>`;
}
$('#bookClientRes').onclick=e=>{
  const b=e.target.closest('.book-pick'); if(!b||!bookCtx) return;
  $('#bookClientRes').innerHTML='';
  if(b.dataset.new){
    bookCtx.client_id=null; bookCtx.isNew=true;
    const q=$('#bookClientQ').value.trim();
    $('#bookNew').style.display='';
    // что начали вводить — то и подставляем: цифры — в телефон, буквы — в имя
    if(/\d{5,}/.test(q.replace(/\D/g,''))) $('#bookNewPhone').value=q; else $('#bookNewName').value=q;
    ($('#bookNewName').value?$('#bookNewPhone'):$('#bookNewName')).focus();
    return;
  }
  bookCtx.client_id=Number(b.dataset.pick); bookCtx.name=b.dataset.name; bookCtx.isNew=false;
  $('#bookClientQ').value=b.dataset.name;
};

async function submitBooking(){
  const ctx=bookCtx; // closeBooking() обнулит bookCtx — держим ссылку для обновления блока
  let newClient=null;
  if(ctx.pick && !ctx.client_id){
    if(!ctx.isNew){ bookErr('Выберите клиента из списка или «Новый клиент»'); return; }
    newClient={name:$('#bookNewName').value.trim(), phone:$('#bookNewPhone').value.trim()};
    if(!newClient.name || newClient.phone.replace(/\D/g,'').length<10){ bookErr('Для нового клиента нужны имя и телефон'); return; }
  }
  const items=[];
  for(const [i,row] of bookRows.entries()){
    const nth = bookRows.length>1 ? `Запись ${i+1}: ` : '';
    const staff=staffId(row), service=serviceOf(row), tsel=fld(row,'Time'), dt=tsel.value;
    if(!staff){ bookErr(nth+'выберите мастера из списка — имя должно совпасть'); return; }
    if(!service){ bookErr(nth+'выберите услугу из списка — название должно совпасть'); return; }
    if(!dt){ bookErr(nth+'выберите дату и время'); return; }
    // один и тот же мастер на то же самое время — это промах админа, а не «параллельная
    // работа»: разные мастера в одно время нормальны, один мастер дважды — нет
    if(items.some(it=>it.staff_id===Number(staff) && it.datetime===dt)){
      bookErr(nth+'этот мастер уже стоит на это же время в другой строке'); return;
    }
    const len = tsel.selectedOptions[0]?.dataset.len || service.seance_length || 0;
    items.push({staff_id:Number(staff), service_ids:[Number(service.id)],
      datetime:dt, seance_length:Number(len)||undefined,
      company_id:Number(bookCid(row))||null});   // салон у каждой строки свой
  }
  // из «Салона» записывает управляющая — имя админа у неё не спрашиваем
  const admin=ctx.who || await needAdmin(); if(!admin) return;
  const btn=$('#bookSubmit'); btn.disabled=true;
  btn.textContent = items.length>1 ? `Записываем (${items.length})…` : 'Записываем…';
  bookErr('');
  try{
    const r = await api('/api/booking/create',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        client_id:ctx.client_id||null, company_id:Number(bookCid(bookRows[0]))||null, items,
        new_client:newClient, from_salon:Boolean(ctx.from_salon),
        comment:$('#bookComment').value.trim(),
        task_id:ctx.task_id||null, member_id:ctx.member_id||null, action_id:ctx.action_id||null,
        note:ctx.noteEl?($(ctx.noteEl)?.value||''):'', admin,
      })});
    closeBooking();
    // Часть записей могла не пройти (окно заняли, пока админ говорил) — созданные остаются,
    // и админ должен УВИДЕТЬ, чего не хватает: повторной отправкой мы бы задвоили удачные.
    const made=(r.created||[]).map(c=>`${c.when}${c.staff?' · '+c.staff:''}`).join(' | ');
    const nameOf = id => bookRows.map(row=>row.staffAll.find(s=>String(s.id)===String(id))?.name)
      .find(Boolean) || 'мастер';
    if(r.failed?.length) toast(`Записан частично: ${made}. НЕ прошло — ${
      r.failed.map(f=>`${nameOf(f.staff_id)}: ${f.error}`).join('; ')}`,'bad');
    else toast(`Записан. ${made}`);
    // из правки результата вернёмся туда, откуда пришли: блок списка или текущая вкладка
    if(ctx.action_id){ closeFix(); if(ctx.listId) await reloadListBlock(ctx.listId); else reloadCurrentView(); }
    else if(ctx.list_id) await reloadListBlock(ctx.list_id);
    else if(ctx.onDone) ctx.onDone();   // «Салон»: окно занято — перерисовать окна и день
    else loadTasks();
  }catch(e){ bookErr(e.message||'Не удалось создать запись'); btn.disabled=false; btn.textContent='Записать в YClients'; }
}
// «запись уже создана в YClients» — просто фиксируем звонок как раньше, без создания записи
async function bookJustMark(){
  const ctx=bookCtx;
  const note = ctx.noteEl ? ($(ctx.noteEl)?.value||'') : '';
  const admin = await needAdmin(); if(!admin) return;
  closeBooking();
  try{
    if(ctx.action_id){          // пришли из исправления результата — правим тот же звонок
      closeFix();
      await sendFix(ctx.action_id,'booked',note,ctx.listId,null);
    }else if(ctx.task_id){
      await api(`/api/tasks/${ctx.task_id}/action`,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({result:'booked',note,admin})});
      toast('Отмечено'); loadTasks();
    }else if(ctx.member_id){
      await api(`/api/lists/${ctx.list_id}/members/${ctx.member_id}/action`,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({result:'booked',note,admin})});
      toast('Отмечено'); await reloadListBlock(ctx.list_id);
    }
  }catch(e){ actFailed(e,null); }
}

// «Перезвонить», «Не ответил» и «Отказ» открывают календарь повторного контакта:
// клиент называет когда («после обеда», «в четверг»), админ ставит этот срок в календаре.
// До срока задача не мозолит глаза, потом сама возвращается в список.
// write=true — задача из раздела «New»: там не звонят, а пишут, и все подписи меняются.
async function act(taskId,result,btn,write){
  if(result==='callback'||result==='no_answer'||result==='refused'){ openSnooze({kind:'task',taskId,result,btn,write}); return; }
  await sendAct(taskId,result,btn,null,write);
}
// Пока запрос в пути, вторая кнопка не срабатывает: иначе быстрый двойной клик уходил
// двумя запросами (сервер их всё равно склеит, но лишний звонок в YClients ни к чему).
let actBusy=false;
// Фиксация не прошла — карточка ОСТАЁТСЯ на месте вместе с набранной заметкой, обведённая
// красным, и админ видит, что надо нажать ещё раз. Молчаливый провал здесь дороже всего:
// разговор уже состоялся, второй раз человеку никто не позвонит.
function actFailed(e,btn){
  const card = btn?.closest('.task,.member');
  if(card){
    card.style.opacity='';
    card.classList.add('act-failed');
    setTimeout(()=>card.classList.remove('act-failed'),6000);
  }
  toast('НЕ СОХРАНИЛОСЬ: '+(e instanceof ApiError ? e.message : 'попробуйте нажать ещё раз'),'bad');
  console.error('[act]', e);
}
async function sendAct(taskId,result,btn,until,write){
  if(actBusy) return; actBusy=true; if(btn) btn.disabled=true;
  try{ await doSendAct(taskId,result,btn,until,write); }
  catch(e){ actFailed(e,btn); }
  finally { actBusy=false; if(btn) btn.disabled=false; }
}
async function doSendAct(taskId,result,btn,until,write){
  const note = $('#note-'+taskId)?.value || '';
  const admin = await needAdmin(); if(!admin) return;
  await api(`/api/tasks/${taskId}/action`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({result,note,admin,snooze_until:until})});
  const card = btn?.closest('.task') || document.querySelector(`.task[data-id="${taskId}"]`);
  if(card){card.style.transition='opacity .25s';card.style.opacity='0';}
  setTimeout(loadTasks,260);
  toast(result==='booked'?'Записан'
    : result==='written'?'Написали — карточка убрана'
    : result==='no_calls'?`Не звоним ${NO_CALLS_DAYS} дней — вернётся ${whenLabel(until)}`
    : result==='refused'&&until?`Отказ сохранён · Написать ${whenLabel(until)}`
    : until?`${write?'Написать':'Перезвонить'} ${whenLabel(until)}`
    : result==='callback'?'Отложено на завтра':'Отмечено');
}

// --- КОГДА ПЕРЕЗВОНИТЬ (календарь + быстрые варианты) ---
let snoozeCtx=null;
const pad2 = n => String(n).padStart(2,'0');
const ymd  = d => `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;
const DOW  = ['воскресенье','понедельник','вторник','среду','четверг','пятницу','субботу'];
// «2026-10-17» → «17.10». Для «не звонить до …» день недели из whenLabel не нужен:
// фраза складывалась в «не звонить до в субботу, 17.10».
const dateLabel = d => { const [, m, dd] = String(d).split(' ')[0].split('-'); return `${dd}.${m}`; };
// «2026-08-12 15:00» → «во вторник, 12.08 в 15:00»
function whenLabel(until){
  const [d,t]=until.split(' ');
  const dt=new Date(d+'T00:00:00');
  const today=ymd(new Date()), tomorrow=ymd(new Date(Date.now()+864e5));
  const day = d===today?'сегодня' : d===tomorrow?'завтра'
    : `в ${DOW[dt.getDay()]}, ${pad2(dt.getDate())}.${pad2(dt.getMonth()+1)}`;
  return day + (t?` в ${t}`:'');
}
// Быстрые варианты. «Позже сегодня» = через два часа, округлённо до часа; после 21:00
// его не предлагаем — салон закрывается, звонить уже некому.
function snoozeQuickOptions(){
  const now=new Date();
  const later=new Date(now.getTime()+2*3600e3); later.setMinutes(0,0,0);
  const out=[];
  // «Позже сегодня» предлагаем, только если эти два часа не перевалили за полночь
  // и салон ещё работает — иначе вариант бессмысленный
  if(ymd(later)===ymd(now) && later.getHours()<21) out.push({lbl:'Позже сегодня',
    sub:`в ${pad2(later.getHours())}:00`, date:ymd(later), time:`${pad2(later.getHours())}:00`});
  const d1=new Date(Date.now()+864e5), d3=new Date(Date.now()+3*864e5), d7=new Date(Date.now()+7*864e5);
  out.push({lbl:'Завтра',sub:`${pad2(d1.getDate())}.${pad2(d1.getMonth()+1)}`,date:ymd(d1),time:''});
  out.push({lbl:'Через 3 дня',sub:`${pad2(d3.getDate())}.${pad2(d3.getMonth()+1)}`,date:ymd(d3),time:''});
  out.push({lbl:'Через неделю',sub:`${pad2(d7.getDate())}.${pad2(d7.getMonth()+1)}`,date:ymd(d7),time:''});
  if(snoozeCtx?.result==='refused'){
    const d90=new Date(); d90.setDate(d90.getDate()+90);
    out.push({lbl:'Через 90 дней',sub:`${pad2(d90.getDate())}.${pad2(d90.getMonth()+1)}`,date:ymd(d90),time:''});
  }
  return out;
}
// ctx: {kind:'task', taskId, result, btn} | {kind:'member', listId, memberId, result, btn}
function openSnooze(ctx){
  snoozeCtx=ctx;
  const {result,btn}=ctx;
  const refusal=result==='refused';
  // берём только имя, без бейджа филиала, который лежит в том же .tname
  const name=ctx.name||(btn?.closest('.task,.member')?.querySelector('.tname')?.firstChild?.textContent||'').trim();
  $('#snoozeTitle').textContent = refusal?'Когда можно написать снова?':ctx.write?(result==='no_answer'?'Когда написать снова?':'Когда написать?')
    : result==='no_answer'?'Когда набрать снова?':'Когда перезвонить?';
  $('#snoozeWho').textContent = (name?`${name}. `:'')
    + (refusal?'Клиент отказался. Сохраним отказ и вернём карточку к выбранной дате повторного контакта.'
      : ctx.write?(result==='no_answer'?'Не ответил — ':'')+'карточка вернётся в «Обзвон» к выбранному времени.'
      : result==='no_answer'?'Не дозвонились — задача вернётся в список к выбранному времени.'
                           :'Клиент просил перезвонить — задача вернётся в список к выбранному времени.');
  $('#snoozeNoCallsLbl').textContent = ctx.write
    ? 'Клиент просит его не беспокоить?' : 'Клиент просит вообще не звонить?';
  const opts=snoozeQuickOptions();
  $('#snoozeQuick').innerHTML=opts.map((o,i)=>
    `<button type="button" data-i="${i}">${o.lbl}<span class="d">${o.sub}</span></button>`).join('');
  $('#snoozeQuick').querySelectorAll('button').forEach(b=>{
    b.onclick=()=>{const o=opts[+b.dataset.i]; $('#snoozeDate').value=o.date; $('#snoozeTime').value=o.time; syncSnooze();};
  });
  // не дозвонились — по умолчанию пробуем ещё раз сегодня, иначе завтра
  const def = refusal ? opts.find(o=>o.lbl==='Через 90 дней')
    : (result==='no_answer' && opts[0].date===ymd(new Date())) ? opts[0] : opts.find(o=>o.lbl==='Завтра');
  $('#snoozeSubmit').textContent=refusal?'Сохранить отказ':'Отложить';
  $('#snoozeDate').min=ymd(new Date());
  $('#snoozeDate').value=def.date; $('#snoozeTime').value=def.time;
  syncSnooze();
  $('#snoozeModal').classList.add('open');
}
function closeSnooze(){ $('#snoozeModal').classList.remove('open'); snoozeCtx=null; }
function snoozeValue(){
  const d=$('#snoozeDate').value, t=$('#snoozeTime').value;
  if(snoozeCtx?.result==='refused' && (d<ymd(new Date())
    || (t && new Date(d+'T'+t+':00')<=new Date())))return null;
  return d ? (t? `${d} ${t}` : d) : null;
}
// подсветка выбранного варианта + человеческая подпись «перезвонить …»
function syncSnooze(){
  const v=snoozeValue();
  const d=$('#snoozeDate').value, t=$('#snoozeTime').value;
  const opts=snoozeQuickOptions();
  $('#snoozeQuick').querySelectorAll('button').forEach(b=>{
    const o=opts[+b.dataset.i];
    b.classList.toggle('on', !!o && o.date===d && (o.time||'')===(t||''));
  });
  // отложенное на сегодня из списка не исчезает — карточка остаётся, но красной
  const verb = snoozeCtx?.write || snoozeCtx?.result==='refused' ? 'написать' : 'перезвонить';
  $('#snoozeWhen').innerHTML = !v ? 'Выберите дату'
    : d===ymd(new Date()) ? `Останется в списке красной карточкой — <b>${verb}${t?' в '+t:' сегодня'}</b>`
    : `Вернём в задачи <b>${whenLabel(v)}</b>${t?'':' — с утра'}`;
  $('#snoozeSubmit').disabled = !v;
}
$('#snoozeDate').oninput=syncSnooze;
$('#snoozeTime').oninput=syncSnooze;
$('#snoozeModal').onclick=e=>{ if(e.target.id==='snoozeModal') closeSnooze(); };
// одна отправка для задач и для участников списков — разница только в эндпоинте
async function submitSnooze(result,until){
  const ctx=snoozeCtx; closeSnooze();
  if(ctx.kind==='fix') await sendFix(ctx.actionId,result,$('#fixNote').value,ctx.listId,until);
  else if(ctx.kind==='member') await sendMemAct(ctx.listId,ctx.memberId,result,ctx.btn,until);
  else await sendAct(ctx.taskId,result,ctx.btn,until,ctx.write);
}
$('#snoozeSubmit').onclick=async()=>{
  if(!snoozeCtx) return;
  const v=snoozeValue(); if(!v) return;
  await submitSnooze(snoozeCtx.result,v);
};
// «Просил не звонить» — не отказ и не «никогда»: пауза на два месяца. Клиент исчезает
// из задач, движок его тоже не предлагает (карантин в rules.js), потом вернётся сам.
const NO_CALLS_DAYS=60;
$('#snoozeNoCalls').onclick=async(e)=>{
  e.preventDefault();
  if(!snoozeCtx) return;
  await submitSnooze('no_calls',ymd(new Date(Date.now()+NO_CALLS_DAYS*864e5)));
};

// --- СПИСКИ ОБЗВОНА НА ДАШБОРДЕ ---
async function loadLists(){
  const lists = await api('/api/lists');
  const sec=$('#listSection'), box=$('#listBlocks');
  if(!lists.length){sec.style.display='none';box.innerHTML='';return;}
  sec.style.display='';
  box.innerHTML = lists.map(l=>{
    const pct = l.total? Math.round(l.done/l.total*100):0;
    return `<div class="listblock" data-id="${l.id}">
      <div class="lb-head" onclick="toggleList(${l.id})">
        <span class="lb-chev">${ICON.chev}</span>
        <div>
          <div class="lb-name">${l.name}</div>
          <div class="lb-count">обработано ${l.done} из ${l.total}</div>
        </div>
        <span class="lb-assignee ${l.assignee?'':'empty'}" data-name="${(l.assignee||'').replace(/"/g,'&quot;')}"
          title="Ответственный за список — нажмите, чтобы изменить"
          onclick="event.stopPropagation();setAssignee(${l.id},'${(l.assignee||'').replace(/'/g,"\\'")}')">${ICON.user}${l.assignee||'без ответственного'}</span>
        <div class="lb-actions">
          <div class="lb-progress"><div style="width:${pct}%"></div></div>
          <span class="lb-del" title="Убрать с дашборда" onclick="event.stopPropagation();archiveList(${l.id},'${l.name.replace(/'/g,"\\'")}')">${ICON.trash}</span>
        </div>
      </div>
      <div class="lb-body" id="lb-body-${l.id}"></div>
    </div>`;
  }).join('');
}
async function toggleList(id){
  const block=document.querySelector(`.listblock[data-id="${id}"]`);
  const wasOpen=block.classList.contains('open');
  block.classList.toggle('open');
  if(wasOpen) return;
  // список обзванивает тот, на кого он записан — подставляем его в «Кто звонит».
  // Если звонит кто-то другой, поле рядом, можно переключить.
  const who=block.querySelector('.lb-assignee')?.dataset.name||'';
  const sel=$('#adminSelCalls');
  if(who && [...sel.options].some(o=>o.value===who)) sel.value=who;
  const body=$('#lb-body-'+id);
  body.innerHTML='<div class="muted" style="padding:12px 0">Загрузка…</div>';
  body.innerHTML = renderMembers(id, await api(`/api/lists/${id}/members`));
}
// В работе остаются только те, кому ещё звонить сегодня. Отложенные «на потом» и уже
// обработанные не мозолят глаза — они под свёртками внизу, вместе с их результатами.
function renderMembers(listId,members){
  const today=ymd(new Date());
  const soon=m=>m.status!=='done'&&(m.status!=='snoozed'||(m.callback_at||'').slice(0,10)<=today);
  const active=members.filter(soon);
  const later=members.filter(m=>m.status==='snoozed'&&!soon(m));
  const done=members.filter(m=>m.status==='done');
  const group=(list,label)=>list.length
    ? `<details class="mem-group"><summary>${label} · ${list.length}</summary>
         ${list.map(m=>renderMember(listId,m)).join('')}</details>` : '';
  return (active.length? active.map(m=>renderMember(listId,m)).join('')
       : '<div class="empty">Все обработаны — загляните в свёртки ниже</div>')
    + group(later,'Отложенные') + group(done,'Обработанные');
}
function renderMember(listId,m){
  const done=m.status==='done';
  const R={booked:'записал',callback:'перезвонить',no_answer:'не ответил',refused:'отказ',no_calls:'просил не звонить',coming:'придёт'};
  // отложенный на потом участник помечается сроком; наступил срок — карточка красная
  // у списков, обработанных до появления сроков, callback_at пуст — такие показываем обычными
  const later = m.status==='snoozed' && !!m.callback_at && !m.callback_today;
  // Клиент мог записаться сам уже после разговора. Тогда бейдж записи вытесняет и «перезвонить»,
  // и «не звонить до …»: звонить больше незачем, а старая пометка вводила админа в заблуждение.
  // У строк, где админ сам отметил «записал/придёт», записи не дублируем — это уже видно.
  const b = m.booking, selfBooked = !!b && !(done && (m.result==='booked'||m.result==='coming'));
  const cbShown = !selfBooked && m.callback_today;
  return `<div class="member ${done?'done':''}${cbShown?' callback-today':''}${later&&!selfBooked?' later':''}" id="mem-${m.member_id}">
    <div class="left">
      ${selfBooked?`<span class="cb-badge booked">${ICON.check}записан ${fmtDT(b.date)}${b.staff?' · '+esc(b.staff):''}</span>`:''}
      ${cbShown?`<span class="cb-badge">${ICON.clock}${m.result==='refused'?'написать':'перезвонить'}${cbTime(m.callback_at)}</span>`:''}
      ${later&&!selfBooked?`<span class="cb-badge later">${ICON.clock}${m.result==='no_calls'?`не звонить до ${dateLabel(m.callback_at)}`:`${m.result==='refused'?'написать':'перезвонить'} ${whenLabel(m.callback_at)}`}</span>`:''}
      <div class="tname" onclick="openClient(${m.client_id})">${m.name||'Без имени'}</div>
      <div class="tmeta"><span class="phone">${m.phone||'—'}</span> · совпадений: ${m.match_visits} · ${rub(m.match_spent)}${m.favorite_staff?' · '+m.favorite_staff:''}</div>
      ${done?`<div class="treason">✓ ${R[m.result]||'обработан'}${m.note?' — «'+m.note+'»':''} · ${m.admin||''}
        ${m.action_id?`<button class="jr-fix" title="Изменить результат — клиент передумал"
          onclick="openFix(${m.action_id},'${q1(m.name)}','${m.result||''}','${q1(m.note||'')}',${m.client_id},${listId})">изменить</button>`:''}
      </div>`:''}
    </div>
    ${done?'':`<div class="actions">
      <div class="res-row">${RES_LIST.map(r=>`<button class="res ${r.cls}" onclick="${r.k==='booked'
        ? `openBooking({client_id:${m.client_id},name:'${q1(m.name)}',member_id:${m.member_id},list_id:${listId},noteEl:'#memnote-${m.member_id}'})`
        : `memAct(${listId},${m.member_id},'${r.k}',this)`}">${r.t}</button>`).join('')}</div>
      <textarea placeholder="Заметка о звонке…" id="memnote-${m.member_id}"
        oninput="saveDraft('/api/lists/${listId}/members/${m.member_id}/note',this)"
        onblur="saveDraft('/api/lists/${listId}/members/${m.member_id}/note',this,true)">${esc(m.draft_note||'')}</textarea>
    </div>`}
    <button class="row-x" title="Убрать из списка"
      onclick="removeMember(${listId},${m.member_id},'${q1(m.name)}')">✕</button>
  </div>`;
}
// Убрать клиента из списка обзвона: попал по ошибке или звонить передумали.
// История его звонков остаётся в карточке — удаляется только строка списка.
async function removeMember(listId,memberId,name){
  if(!confirm(`Убрать ${name||'клиента'} из списка?`)) return;
  await api(`/api/lists/${listId}/members/${memberId}`,{method:'DELETE'});
  toast('Убран из списка');
  await reloadListBlock(listId);
}
async function memAct(listId,memberId,result,btn){
  // Тот же календарь повторного контакта, что и в задачах.
  if(result==='callback'||result==='no_answer'||result==='refused'){ openSnooze({kind:'member',listId,memberId,result,btn}); return; }
  await sendMemAct(listId,memberId,result,btn,null);
}
async function sendMemAct(listId,memberId,result,btn,until){
  if(actBusy) return; actBusy=true; if(btn) btn.disabled=true;
  try{ await doSendMemAct(listId,memberId,result,btn,until); }
  catch(e){ actFailed(e,btn); }
  finally { actBusy=false; if(btn) btn.disabled=false; }
}
async function doSendMemAct(listId,memberId,result,btn,until){
  const note=$('#memnote-'+memberId)?.value||'';
  const admin=await needAdmin(); if(!admin) return;
  await api(`/api/lists/${listId}/members/${memberId}/action`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({result,note,admin,snooze_until:until})});
  toast(result==='booked'?'Записан'
    : result==='no_calls'?`Не звоним ${NO_CALLS_DAYS} дней — вернётся ${whenLabel(until)}`
    : result==='refused'&&until?`Отказ сохранён · Написать ${whenLabel(until)}`
    : until?`Перезвонить ${whenLabel(until)}`
    : 'Отмечено');
  await reloadListBlock(listId);
}
// перерисовать участников списка и прогресс (после звонка или записи)
async function reloadListBlock(listId){
  const members=await api(`/api/lists/${listId}/members`);
  const body=$('#lb-body-'+listId);
  if(body) body.innerHTML=renderMembers(listId,members);
  const done=members.filter(m=>m.status==='done'||m.status==='snoozed').length;  // «перезвонить» тоже работа
  const block=document.querySelector(`.listblock[data-id="${listId}"]`);
  if(!block) return;
  block.querySelector('.lb-count').textContent=`обработано ${done} из ${members.length}`;
  block.querySelector('.lb-progress>div').style.width=(members.length?Math.round(done/members.length*100):0)+'%';
}
async function setAssignee(id,current){
  const name=prompt('Ответственный администратор (пусто — убрать):',current||currentAdmin()||'');
  if(name===null) return;
  await api(`/api/lists/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({assignee:name})});
  toast(name.trim()?`Ответственный: ${name.trim()}`:'Ответственный убран');
  loadLists();
}
async function archiveList(id,name){
  if(!confirm(`Убрать список «${name}» с дашборда? История звонков сохранится в карточках клиентов.`)) return;
  await api(`/api/lists/${id}`,{method:'DELETE'});
  toast('Список убран');
  loadLists();
}

// --- ОБЗОР ---
// Период вкладки — произвольный отрезок дат, который задаётся календарём сверху.
// Он один на всю вкладку: цифры, таблица админов и журнал под ними должны говорить
// об одном и том же времени, иначе владелец сравнивает несравнимое.
let ovPeriod=null;    // {from,to} 'YYYY-MM-DD' по времени салона; null — сервер сам подставит сегодня
let ovToday=null;     // сегодня по серверу (МСК), а не по часам компьютера
let ovCalYM=null;     // месяц, открытый в календаре
let ovPickFrom=null;  // первый клик диапазона, ждём второй
let ovCalReady=false;

// день ± N суток без часовых поясов: полдень UTC не перескакивает через сутки
const ovShift=(day,delta)=>{ const d=new Date(day+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+delta); return d.toISOString().slice(0,10); };
const ovSpan=(a,b)=>Math.round((new Date(b+'T12:00:00Z')-new Date(a+'T12:00:00Z'))/864e5)+1;
const ovLocalToday=()=>new Date(Date.now()+3*36e5).toISOString().slice(0,10);  // запасной вариант до первого ответа сервера
// период добавляется ко ВСЕМ запросам вкладки — и к сводке, и к журналу
const ovUrl=u=>bp(ovPeriod ? u+(u.includes('?')?'&':'?')+`from=${ovPeriod.from}&to=${ovPeriod.to}` : u);
const ovIsToday=()=>!!(ovPeriod && ovPeriod.from===ovPeriod.to && ovPeriod.to===ovToday);
function ovPeriodLabel(){
  if(!ovPeriod) return 'Сегодня';
  const {from,to}=ovPeriod;
  if(from===to) return from===ovToday ? 'Сегодня' : fmtBdShort(from);
  return `${fmtBdShort(from)} — ${fmtBdShort(to)} · ${plural(ovSpan(from,to),'день','дня','дней')}`;
}

async function loadOverview(){
  const live = GLASS ? loadOvLive() : null;   // раздел «Сегодня» темы «Стекло» — параллельно
  const s = await api(ovUrl('/api/stats'));
  if(s.period) ovPeriod=s.period;
  if(s.today) ovToday=s.today;
  const per = ovIsToday() ? 'сегодня' : 'за период';
  $('#ovRangeLabel').textContent = ovPeriodLabel();
  $('#ovAdminsTitle').textContent = 'Работа администраторов '+per;
  $('#ovKpis').innerHTML = [
    ['Открытых задач', s.open_total],
    ['Обработано '+per, s.done_today],
    ['Записано '+per, s.booked_today],
    ['Конверсия в запись', s.conversion_pct+'%'],
    // задача закрылась записью, а звонка не было: человек записался сам или его завели
    // в YClients мимо CRM. Не работа администратора, но и не «ничего не произошло»
    ['Записались без звонка', s.self_booked ?? 0],
    // «глубокий сон» — холодные звонки, в конверсию выше не входят (иначе роняли бы проценты
    // админов), но работа сделана — показываем отдельно: звонков и сколько из них записались
    ['Deep Sleep: звонков · записей', `${s.deep_sleep?.calls ?? 0} · ${s.deep_sleep?.booked ?? 0}`],
    ['Всего клиентов', s.clients_total],
  ].map(([l,n])=>`<div class="card kpi"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('');

  const L=s.open_by_type.labels||{};
  const types=Object.entries(s.open_by_type).filter(([k])=>k!=='labels');
  const max=Math.max(1,...types.map(([,v])=>v));
  $('#ovTypes').innerHTML = types.length? types.map(([k,v])=>`
    <div style="margin-bottom:10px">
      <div style="display:flex;justify-content:space-between;font-size:14px;margin-bottom:4px"><span>${L[k]||k}</span><span class="muted">${v}</span></div>
      <div style="height:8px;background:var(--panel2);border-radius:6px;overflow:hidden"><div style="height:100%;width:${v/max*100}%;background:var(--accent)"></div></div>
    </div>`).join('') : '<div class="muted">Открытых задач нет</div>';

  const tb=$('#ovAdmins tbody');
  tb.innerHTML = s.by_admin.length? s.by_admin.map(a=>{
    const conv=a.total?Math.round(a.booked/a.total*100):0;
    const deep=a.deep ? `${a.deep}${a.deep_booked?` <span class="muted">(записано ${a.deep_booked})</span>`:''}` : '—';
    return `<tr><td>${a.admin}</td><td>${a.total}</td><td>${a.booked}</td><td>${a.total?conv+'%':'—'}</td><td>${deep}</td></tr>`;
  }).join('') : `<tr><td colspan="5" class="muted">${ovIsToday()?'Сегодня ещё не было звонков':'За выбранный период звонков не было'}</td></tr>`;

  renderOvCal();
  loadJournal();
  if(live) await live;
}
const JR_RES={booked:'Записан',coming:'Придёт',refused:'Отказ',callback:'Перезвонить',no_answer:'Не ответил',no_calls:'Просил не звонить',wrong_number:'Неверный номер',done:'Обработан',written:'Написали',self_booked:'Сам записался'};
const loadJournal = () => renderJournal(ovUrl('/api/overview/journal'), $('#jrResult').value, $('#ovJournal'));
// url приходит уже с филиалом и периодом: у «Обзора» период общий на вкладку,
// у «Обзвонов» — свой выбор глубины в днях
async function renderJournal(url,result,box){
  const r=await api(url+(result?(url.includes('?')?'&':'?')+`result=${result}`:''));
  if(!r.items.length){ box.innerHTML='<div class="empty">За выбранный период звонков нет</div>'; return; }
  box.innerHTML=r.items.map(it=>{
    // Задача, снятая записью без звонка. Разговора не было — значит, нет ни администратора,
    // ни результата, ни кнопки «изменить»: править тут нечего, это просто факт.
    if(it.shown_result==='self_booked'){
      const k=it.booking;
      return `<div class="jr-item">
        <span class="jr-res self_booked">Сам записался</span>
        <div class="jr-body">
          <div class="jr-name" onclick="openClient(${it.client_id})">${it.name||'Без имени'}${branchTag(it.branch)}</div>
          <div class="jr-meta"><span class="phone">${it.phone||'—'}</span> · задача «${esc(it.task_label||'')}» снята: клиент записан мимо CRM</div>
          ${k?`<div class="jr-booking">Запись: ${k.service?esc(k.service)+' · ':''}${k.staff?esc(k.staff)+' · ':''}${fmtDT(k.date)}${k.branch?' · '+esc(k.branch):''}</div>`:''}
        </div>
        <div class="jr-when">${fmtDT(it.created_at)}</div>
      </div>`;
    }
    const b=it.booking;
    const booking=b?`<div class="jr-booking">Записан: ${b.service||'услуга'} · ${b.staff||'мастер'} · ${fmtDT(b.date)}${b.branch?' · '+b.branch:''}</div>`:'';
    // Разговор кончился ничем («отказ», «просил не звонить», «не ответил»), а человек всё-таки
    // в журнале. Результат звонка не трогаем — это история; запись показываем рядом, иначе
    // владелец видит «просил не звонить» и не знает, что клиент давно записан.
    const nb=it.booked_now;
    const nowBooked=nb?`<div class="jr-booking now">Записан позже: ${fmtDT(nb.date)}${nb.staff?' · '+esc(nb.staff):''}${nb.branch?' · '+esc(nb.branch):''}</div>`:'';
    return `<div class="jr-item">
      <span class="jr-res ${it.shown_result||it.result||'no_answer'}">${JR_RES[it.shown_result||it.result]||'звонок'}</span>
      <div class="jr-body">
        <div class="jr-name" onclick="openClient(${it.client_id})">${it.name||'Без имени'}${branchTag(it.branch)}</div>
        ${it.callback_at?`<div class="jr-callback">${ICON.clock}${it.result==='no_calls'?`не звонить до ${dateLabel(it.callback_at)}`:`${it.result==='refused'?'написать':'набрать'} ${whenLabel(it.callback_at)}`}</div>`:''}
        <div class="jr-meta"><span class="phone">${it.phone||'—'}</span> · звонил: <b>${it.admin||'—'}</b></div>
        ${it.note?`<div class="jr-note">«${it.note}»</div>`:''}
        ${booking}${nowBooked}
      </div>
      <div class="jr-when">${fmtDT(it.created_at)}
        <button class="jr-fix" title="Изменить результат — клиент передумал"
          onclick="openFix(${it.id},'${q1(it.name)}','${it.result||''}','${q1(it.note||'')}',${it.client_id},null)">изменить</button>
      </div>
    </div>`;
  }).join('');
}
$('#jrResult').onchange=loadJournal;

// --- Календарь периода «Обзора» ---
// Тот же месячный календарь, что на вкладке ДР, но выбирается не день, а отрезок:
// первый клик — начало, второй — конец (клик по тому же дню = один день). Рядом
// поля «с» и «по» — когда границы известны заранее, их быстрее вписать, чем листать
// месяцы. Быстрые кнопки под сеткой оставляют прежние привычные 1/7/30 дней.
const OV_HINT='Кликните первый день периода, затем последний';
function renderOvCal(){
  if(!ovCalReady){
    ovCalReady=true;
    $('#ovMonthSel').innerHTML=MONTHS_RU.map((m,i)=>`<option value="${i+1}">${m}</option>`).join('');
  }
  if(!ovToday) ovToday=ovLocalToday();
  if(!ovCalYM){
    const [y,m]=((ovPeriod&&ovPeriod.to)||ovToday).split('-').map(Number);
    ovCalYM={year:y,month:m};
  }
  const {year,month}=ovCalYM;
  $('#ovMonthSel').value=String(month);
  // окно лет вокруг текущего: обзор нужен по свежей работе, а не для листания архива
  const ty=Number(ovToday.slice(0,4));
  const years=[]; for(let y=ty-3;y<=ty;y++) years.push(y);
  if(!years.includes(year)) years.push(year);
  years.sort((a,b)=>a-b);
  $('#ovYearSel').innerHTML=years.map(y=>`<option value="${y}">${y}</option>`).join('');
  $('#ovYearSel').value=String(year);
  ovSyncFields();

  // пока ждём второй клик, подсвечен только уже выбранный день
  const from = ovPickFrom || (ovPeriod?ovPeriod.from:null);
  const to   = ovPickFrom ? ovPickFrom : (ovPeriod?ovPeriod.to:null);
  const days=new Date(year,month,0).getDate();
  const shift=(new Date(year,month-1,1).getDay()+6)%7;   // понедельник — первый столбец
  const cells=[];
  for(let i=0;i<shift;i++) cells.push('<div class="bd-cell empty"></div>');
  for(let d=1;d<=days;d++){
    const iso=`${year}-${String(month).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const cls=['bd-cell'];
    const future = iso>ovToday;                 // звонков в будущем нет — выбирать нечего
    if(future) cls.push('off');
    if(iso===ovToday) cls.push('today');
    if(from && to && iso>from && iso<to) cls.push('in');
    if(iso===from || iso===to) cls.push('sel');
    cells.push(`<div class="${cls.join(' ')}"${future?'':` onclick="ovPickDay('${iso}')"`}><span class="d">${d}</span></div>`);
  }
  $('#ovGrid').innerHTML=cells.join('');
}
// Поля «с» и «по» всегда показывают текущий период — и когда его выбрали в сетке,
// и когда нажали быструю кнопку. Дальше будущего пускать некуда: звонков там нет.
function ovSyncFields(){
  const f=$('#ovFrom'), t=$('#ovTo');
  if(document.activeElement!==f) f.value = ovPeriod?ovPeriod.from:'';
  if(document.activeElement!==t) t.value = ovPeriod?ovPeriod.to:'';
  f.max=ovToday; t.max=ovToday;
}
function ovPickDay(iso){
  if(iso>ovToday) return;
  if(!ovPickFrom){
    ovPickFrom=iso;
    $('#ovCalHint').textContent=`Начало: ${fmtBdShort(iso)}. Кликните последний день (или этот же — за один день)`;
    renderOvCal();
    return;
  }
  let from=ovPickFrom, to=iso;
  if(from>to) [from,to]=[to,from];
  ovSetPeriod(from,to);
}
function ovSetPeriod(from,to){
  ovPeriod={from,to};
  ovPickFrom=null;
  $('#ovCalHint').textContent=OV_HINT;
  $('#ovRangeLabel').textContent=ovPeriodLabel();
  renderOvCal();
  loadOverview();
}
function ovPreset(days){
  if(!ovToday) ovToday=ovLocalToday();
  ovCalYM=null;                              // вернуть календарь к месяцу, где кончается период
  ovSetPeriod(ovShift(ovToday,-(days-1)), ovToday);
}
// Ручной ввод дат. Пустое поле или дата в будущем — не период, ждём, пока допишут.
function ovFieldsChanged(){
  let from=$('#ovFrom').value, to=$('#ovTo').value;
  if(!from || !to) return;
  if(from>to) [from,to]=[to,from];
  if(to>ovToday) to=ovToday;
  if(from>ovToday) from=ovToday;
  if(ovPeriod && ovPeriod.from===from && ovPeriod.to===to) return;
  const [y,m]=to.split('-').map(Number);
  ovCalYM={year:y,month:m};
  ovSetPeriod(from,to);
}
$('#ovFrom').onchange=ovFieldsChanged;
$('#ovTo').onchange=ovFieldsChanged;
$('#ovPrev').onclick=()=>{ let {year,month}=ovCalYM; month--; if(month<1){month=12;year--;} ovCalYM={year,month}; renderOvCal(); };
$('#ovNext').onclick=()=>{ let {year,month}=ovCalYM; month++; if(month>12){month=1;year++;} ovCalYM={year,month}; renderOvCal(); };
$('#ovMonthSel').onchange=e=>{ ovCalYM={year:ovCalYM.year,month:Number(e.target.value)}; renderOvCal(); };
$('#ovYearSel').onchange=e=>{ ovCalYM={year:Number(e.target.value),month:ovCalYM.month}; renderOvCal(); };
// «Этот месяц» — открытый в календаре месяц целиком, но не заглядывая в будущее
$('#ovMonthAll').onclick=()=>{
  const {year,month}=ovCalYM;
  const first=`${year}-${String(month).padStart(2,'0')}-01`;
  const last=`${year}-${String(month).padStart(2,'0')}-${String(new Date(year,month,0).getDate()).padStart(2,'0')}`;
  ovSetPeriod(first, last>ovToday?ovToday:last);
};
document.querySelectorAll('#ovCal .ov-presets [data-days]').forEach(b=>b.onclick=()=>ovPreset(Number(b.dataset.days)));

// --- ИСПРАВЛЕНИЕ РЕЗУЛЬТАТА ЗВОНКА ---
// Звонок уже зафиксирован, но жизнь поменялась: «отказался» → перезвонил и записался.
// Правим саму запись, а не добавляем новую, иначе в статистике будет два звонка вместо одного.
let fixCtx=null;
function openFix(actionId,name,result,note,clientId,listId){
  fixCtx={actionId,name,listId,clientId};
  $('#fixWho').textContent=(name?name+'. ':'')+'Сейчас записано: '+(JR_RES[result]||'звонок').toLowerCase()+'.';
  $('#fixNote').value=note||'';
  // те же кнопки, что в задачах и списках: «Записать» ведёт в форму записи YClients,
  // «Перезвонить»/«Не ответил» — в календарь, остальное фиксируется сразу
  $('#fixButtons').innerHTML=RES_LIST.map(r=>
    `<button class="res ${r.cls}" data-k="${r.k}">${r.t}</button>`).join('');
  $('#fixButtons').querySelectorAll('button').forEach(b=>{ b.onclick=()=>fixPick(b.dataset.k); });
  $('#fixModal').classList.add('open');
}
function closeFix(){ $('#fixModal').classList.remove('open'); fixCtx=null; }
$('#fixModal').onclick=e=>{ if(e.target.id==='fixModal') closeFix(); };

function fixPick(result){
  const ctx=fixCtx;
  if(result==='booked'){        // настоящая запись в YClients, звонок исправится после неё
    closeFix();
    openBooking({client_id:ctx.clientId,name:ctx.name,action_id:ctx.actionId,
      listId:ctx.listId,noteEl:'#fixNote'});
    fixCtx=ctx;                 // контекст нужен после возврата из формы записи
    return;
  }
  if(result==='callback'||result==='no_answer'||result==='refused'){
    $('#fixModal').classList.remove('open');
    openSnooze({kind:'fix',actionId:ctx.actionId,listId:ctx.listId,result,name:ctx.name});
    return;
  }
  closeFix();
  sendFix(ctx.actionId,result,$('#fixNote').value,ctx.listId,null);
}
async function sendFix(actionId,result,note,listId,until){
  const admin = await needAdmin(); if(!admin) return;
  try{
    await api(`/api/actions/${actionId}`,{method:'PATCH',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({result,note,admin,snooze_until:until})});
  }catch(e){ actFailed(e,null); return; }
  toast('Результат изменён: '+(JR_RES[result]||result).toLowerCase()
    + (until?` · ${whenLabel(until)}`:''));
  // правили строку списка — обновляем только её блок, чтобы не схлопнуть раскрытый список
  if(listId) await reloadListBlock(listId); else reloadCurrentView();
}

// --- ОБЗВОНЫ (списки из конструктора) ---
// Отдельная вкладка: у ручных списков своя воронка и свой прогресс, в «Обзоре» они
// размывали бы показатели по автозадачам.
async function loadCalls(withLists=true){
  const s = await api(bp('/api/calls/stats'));
  $('#callKpis').innerHTML = [
    ['Активных списков', s.lists],
    ['Осталось обзвонить', s.left],
    ['Обработано из ' + s.members, s.done],
    ['Записались сегодня', s.booked_today],
    ['Придут на мероприятие', s.coming_today],
    ['Согласились', s.conversion_pct+'%'],
  ].map(([l,n])=>`<div class="card kpi"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('');

  const tb=$('#callAdmins tbody');
  tb.innerHTML = s.by_admin.length? s.by_admin.map(a=>{
    const conv=a.total?Math.round(a.booked/a.total*100):0;
    return `<tr><td>${a.admin}</td><td>${a.total}</td><td>${a.booked}</td><td>${conv}%</td></tr>`;
  }).join('') : '<tr><td colspan="4" class="muted">Сегодня по спискам ещё не звонили</td></tr>';

  if(withLists) await loadLists();
  $('#callsEmpty').style.display = s.lists ? 'none' : '';
  loadCallJournal();
}
const loadCallJournal = () => renderJournal(bp('/api/calls/journal?days='+$('#cjDays').value), $('#cjResult').value, $('#callJournal'));
$('#cjDays').onchange=loadCallJournal;
$('#cjResult').onchange=loadCallJournal;

// --- Поштучная отправка клиента в задачи ------------------------------------
// Кнопка в строке «Клиентов» и «Конструктора»: админ увидел нужного человека — сразу
// поставил задачу позвонить, не собирая ради него целый список обзвона. Дневной набор
// (10 задач на филиал) от этого не меняется — ручные карточки идут сверх лимита и
// автоматической уборкой не снимаются: висят, пока по ним не отметят результат звонка.
const addBtn = (id) => `<button class="row-add" title="Добавить в задачи на обзвон"
  onclick="event.stopPropagation();addToTasks(${id},this)">+ в задачи</button>`;

// «+ в обзвон» — только в конструкторе: там админ разбирает выборку и решает, кого
// доложить в идущую кампанию. В «Клиентах» такой кнопки нет — оттуда работают задачами.
const callsBtn = (id,name) => `<button class="row-add" title="Добавить в список обзвона"
  onclick="event.stopPropagation();addToCalls(${id},this,'${q1(name)}')">+ в обзвон</button>`;

// Диалог выбора списка. Возвращает id списка или null, если админ передумал.
let pickListResolve=null;
function pickCallList(lists,name){
  $('#pickListWho').textContent=`${name||'Клиент'} — выберите список обзвона.`;
  $('#pickListSel').innerHTML=lists.map(l=>{
    const left=Math.max(0,(l.total||0)-(l.done||0));
    return `<option value="${l.id}">${esc(l.name)} — осталось ${left} из ${l.total||0}${l.assignee?' · '+esc(l.assignee):''}</option>`;
  }).join('');
  $('#pickListModal').classList.add('open');
  return new Promise(res=>{ pickListResolve=res; });
}
function closePickList(id){
  $('#pickListModal').classList.remove('open');
  const res=pickListResolve; pickListResolve=null;
  if(res) res(id||null);
}
$('#pickListOk').onclick=()=>closePickList(Number($('#pickListSel').value)||null);
$('#pickListCancel').onclick=()=>closePickList(null);
$('#pickListModal').onclick=e=>{ if(e.target.id==='pickListModal') closePickList(null); };

// Поштучное добавление в обзвон. Списков нет — предлагаем завести первый прямо отсюда,
// один список — кладём в него сразу, несколько — спрашиваем, в какой.
async function addToCalls(id,btn,name){
  const was=btn.textContent;
  const back=()=>{ btn.textContent=was; btn.disabled=false; };
  btn.disabled=true; btn.textContent='…';
  try{
    const lists=await api('/api/lists');
    if(!lists.length){
      const nm=prompt('Активных списков обзвона нет. Создать новый — название:','Точечный обзвон');
      if(!nm){ back(); return; }
      await api('/api/lists',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name:nm,assignee:currentAdmin(),client_ids:[id]})});
      btn.classList.add('done'); btn.textContent='в обзвоне'; btn.title='Список «'+nm+'» создан';
      toast(`Список «${nm}» создан, клиент в нём`);
      return;
    }
    const listId = lists.length===1 ? lists[0].id : await pickCallList(lists,name);
    if(!listId){ back(); return; }   // закрыл диалог — ничего не делаем
    const r=await api(`/api/lists/${listId}/members`,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({client_id:id})});
    btn.classList.add('done');
    btn.textContent = r.already ? 'уже в обзвоне' : 'в обзвоне';
    btn.title = `Список «${r.list_name}»`;
    toast(r.already
      ? `${r.name||'Клиент'} уже ждёт звонка в «${r.list_name}»`
      : `${r.name||'Клиент'} — в списке «${r.list_name}»`);
  }catch(e){
    back();
    toast('Не удалось добавить в обзвон: '+(e.message||''),'bad');
  }
}

async function addToTasks(id,btn){
  const was=btn.textContent;
  btn.disabled=true; btn.textContent='…';
  try{
    const r=await api('/api/tasks/manual',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({client_id:id,admin:currentAdmin()})});
    btn.classList.add('done');
    if(r.already){
      btn.textContent='уже в задачах'; btn.title='Задача уже висит: '+r.type_label;
      toast(`${r.name||'Клиент'} уже в задачах — ${r.type_label}`);
    }else{
      btn.textContent='в задачах'; btn.title='Задача создана, ждёт звонка';
      toast(`${r.name||'Клиент'} — теперь в задачах`);
    }
  }catch(e){
    btn.textContent=was; btn.disabled=false;
    toast('Не удалось добавить в задачи: '+(e.message||''),'bad');
  }
}

// --- КЛИЕНТЫ ---
let searchTimer;
$('#clientSearch').oninput = e=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>loadClients(e.target.value),250);};
$('#clientSource').onchange=()=>loadClients($('#clientSearch').value);
let clientReq=0;
async function loadClients(q=''){
  const myReq=++clientReq;
  const rows = await api(bp('/api/clients?q='+encodeURIComponent(q)+'&source='+encodeURIComponent($('#clientSource').value)));
  if(myReq!==clientReq)return;
  const tb=$('#clientTable tbody');
  tb.innerHTML = rows.map(c=>`
    <tr class="crow" onclick="openClient(${c.id})">
      <td title="${(c.comment||'').replace(/"/g,'&quot;')}">${c.do_not_call?ICON.ban:''}${c.name||'—'}${branchTag(c.branch)}</td>
      <td class="phone">${c.phone||'—'}</td>
      <td>${c.visits_count||0}</td>
      <td>${c.avg_interval_days?'~'+Math.round(c.avg_interval_days)+' дн.':'—'}</td>
      <td>${fmtDate(c.last_visit)}</td>
      <td>${fmtDate(c.predicted_next)}</td>
      <td class="tdadd">${addBtn(c.id)}</td>
    </tr>`).join('') || '<tr><td colspan="7" class="empty">Ничего не найдено</td></tr>';
}

// --- РУЧНЫЕ СПИСКИ: VIP, ДЕПОЗИТ, АЛИСА ---
// Постоянные ручные списки. Клиент живёт в списке, пока админ сам не удалит. Автоматические
// задачи по таким клиентам не ставятся — их ведут персонально; в выборках конструктора они
// при этом видны и помечены бейджем (поле lists у строки выборки).
// Списки отличаются ТОЛЬКО названием и префиксом id-шников в разметке, поэтому вся механика
// (поиск, добавление, заметка, удаление, кнопка в карточке клиента) написана один раз и
// параметризуется slug'ом. На сервере ровно так же — см. MANUAL_LISTS в src/db.js.
// Новый список = строка здесь + строка в MANUAL_LISTS + секция в index.html.
const LIST_UI = {
  vip:     { pre:'vip', icon:'star',   name:'VIP',       tag:'VIP',     intoTx:'в VIP',       inTx:'В VIP',      addTx:'— в VIP',       delTx:'Убрать из VIP' },
  deposit: { pre:'dep', icon:'wallet', name:'«Депозит»', tag:'Депозит', intoTx:'в «Депозит»', inTx:'В Депозите', addTx:'— в «Депозит»', delTx:'Убрать из «Депозита»' },
};
const listIds = { vip:new Set(), deposit:new Set() };
// Бейджи «этот клиент в ручном списке» для таблицы выборки конструктора.
// Раньше таких клиентов там не показывали вовсе; теперь показываем, но помечаем,
// чтобы админ видел, что человека уже ведут персонально.
const listTags = slugs => (slugs||[]).map(sl => LIST_UI[sl]
  ? ` <span class="list-tag lt-${sl}" title="Клиент в списке ${LIST_UI[sl].name} — задачи по нему не ставятся">${LIST_UI[sl].tag}</span>` : '').join('');

async function loadList(slug){
  const u=LIST_UI[slug];
  const r=await api('/api/'+slug);
  listIds[slug]=new Set(r.items.map(i=>i.client_id));
  $('#'+u.pre+'Summary').innerHTML = r.count
    ? `В списке: <b>${plural(r.count,'клиент','клиента','клиентов')}</b> · суммарно потратили ${rub(r.total_spent)}`
    : '';
  const box=$('#'+u.pre+'List');
  if(!r.count){ box.innerHTML=`<div class="empty">Пока пусто. Найдите клиента в поле выше и добавьте его ${u.intoTx}.</div>`; return; }
  box.innerHTML=r.items.map(v=>{
    const br=(v.branches||[]).map(branchTag).join('');
    const n=v.next_visit;
    return `<div class="vip-card lc-${slug} ${slug!=='vip'?'dep':''}">
      <div class="left">
        <div class="vip-nm" onclick="openClient(${v.client_id})"><span class="vip-star">${ICON[u.icon]}</span> ${v.do_not_call?ICON.ban:''}${v.name||'Без имени'}${br}</div>
        <div class="tmeta"><span class="phone">${v.phone||'—'}</span>${v.top_master?' · мастер: '+v.top_master:''} · <span class="status-badge st-${v.status}">${v.status_label}</span></div>
        <div class="vip-metrics">
          <span class="vip-m">потратил <b>${rub(v.spent)}</b></span>
          <span class="vip-m">визитов <b>${v.visits}</b></span>
          <span class="vip-m">средний чек <b>${rub(v.avg_check)}</b></span>
          <span class="vip-m">последний <b>${fmtDate(v.last_visit)}</b>${v.since_last_days!=null?` (${v.since_last_days} дн.)`:''}</span>
          ${v.deposit_balance?`<span class="vip-m">депозит <b>${rub(v.deposit_balance)}</b></span>`:''}
          ${v.cards>1?`<span class="vip-m">карточек в YClients: <b>${v.cards}</b></span>`:''}
        </div>
        ${n?`<div class="vip-next">Записан: ${n.service||'услуга'} · ${n.staff||'мастер'} · ${fmtDT(n.date)}${n.branch?' · '+n.branch:''}</div>`:''}
        <div class="vip-note ${v.note?'':'empty'}" onclick="editListNote('${slug}',${v.client_id},'${q1(v.note)}')">${v.note?v.note:'Добавить заметку'}</div>
      </div>
      <div class="vip-acts">
        <button class="btn" onclick="openClient(${v.client_id})">История</button>
        <button class="vip-del" onclick="removeFromList('${slug}',${v.client_id},'${q1(v.name)}')">${u.delTx}</button>
      </div>
    </div>`;
  }).join('');
}
async function listSuggest(slug,q){
  const u=LIST_UI[slug];
  const box=$('#'+u.pre+'Suggest');
  if(!q.trim()){box.classList.remove('open');box.innerHTML='';return;}
  const list=await api(`/api/${slug}/search?q=`+encodeURIComponent(q));
  box.classList.add('open');
  box.innerHTML = list.length ? list.map(c=>`
    <div class="vip-sug ${c.added?'added':''}" ${c.added?'':`onclick="addToList('${slug}',${c.id},'${q1(c.name)}')"`}>
      <div>
        <div class="nm">${c.name||'Без имени'}${(c.branches||[]).map(branchTag).join('')}</div>
        <div class="mt">${c.phone||'—'} · ${c.visits} визитов · последний ${fmtDate(c.last_visit)}${c.added?` · уже в списке`:''}</div>
      </div>
      <div class="sp">${rub(c.spent)}</div>
    </div>`).join('') : '<div class="vip-sug" style="cursor:default"><div class="mt">Никого не найдено</div></div>';
}
async function addToList(slug,id,name){
  const u=LIST_UI[slug];
  await api('/api/'+slug,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({client_id:id,admin:currentAdmin()})});
  $('#'+u.pre+'Search').value='';$('#'+u.pre+'Suggest').classList.remove('open');
  toast(`${name} ${u.addTx}`);
  await loadList(slug);
}
async function removeFromList(slug,id,name){
  const u=LIST_UI[slug];
  if(!confirm(`Убрать «${name}» из ${u.name}? По клиенту снова начнут ставиться автоматические задачи.`)) return;
  await api(`/api/${slug}/${id}`,{method:'DELETE'});
  toast('Убран из списка');
  await loadList(slug);
}
async function editListNote(slug,id,current){
  const note=prompt(`Заметка по клиенту (${LIST_UI[slug].name}, пусто — убрать):`,current||'');
  if(note===null) return;
  await api(`/api/${slug}/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({note})});
  await loadList(slug);
}
// добавить/убрать прямо из карточки клиента
async function toggleListFromDrawer(slug){
  if(!drawerClientId) return;
  const u=LIST_UI[slug], on=listIds[slug].has(drawerClientId);
  if(on) await api(`/api/${slug}/${drawerClientId}`,{method:'DELETE'});
  else await api('/api/'+slug,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({client_id:drawerClientId,admin:currentAdmin()})});
  if(on) listIds[slug].delete(drawerClientId); else listIds[slug].add(drawerClientId);
  renderListToggle(slug);
  toast(on?`Убран из ${u.name}`:`Добавлен в ${u.name}`);
  if(document.querySelector('.tab.active')?.dataset.view===slug) loadList(slug);
}
function renderListToggle(slug){
  const u=LIST_UI[slug], b=$('#'+u.pre+'Toggle'), on=listIds[slug].has(drawerClientId);
  b.classList.toggle('on',on);
  b.innerHTML = ICON[u.icon] + u.inTx;
}
let listTimer={};
for(const slug of Object.keys(LIST_UI)){
  $('#'+LIST_UI[slug].pre+'Search').oninput=e=>{
    clearTimeout(listTimer[slug]);
    const q=e.target.value;
    listTimer[slug]=setTimeout(()=>listSuggest(slug,q),250);
  };
}

// --- АНАЛИТИКА ---
// Графики рисуем сами, инлайновым SVG: в проекте намеренно нет ни одной внешней
// библиотеки, и заводить её ради столбиков не стоит. Все размеры — в системе координат
// viewBox, наружу SVG растягивается по ширине карточки.

const MONTH_SHORT = ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'];
// '2026-08' → «авг 26»
const mLabel = m => { const [y,mo]=String(m).split('-').map(Number);
  return `${MONTH_SHORT[mo-1]} ${String(y).slice(2)}`; };
// Масштабируем пропорционально: с preserveAspectRatio="none" подписи на осях
// растягивались бы по горизонтали вместе с картинкой и выглядели приплюснутыми.
const svgWrap = (h, inner) =>
  `<svg viewBox="0 0 760 ${h}" class="an-svg">${inner}</svg>`;

// Горизонтальная сетка с подписями значений — общая для столбчатых графиков
function grid(max, top, bottom, fmt=String){
  const steps=4, out=[];
  for(let i=0;i<=steps;i++){
    const v=max*i/steps, y=bottom-(bottom-top)*(i/steps);
    out.push(`<line x1="44" x2="752" y1="${y}" y2="${y}" class="an-grid"/>
      <text x="40" y="${y+4}" class="an-ax" text-anchor="end">${fmt(Math.round(v))}</text>`);
  }
  return out.join('');
}

// Столбцы с накоплением: две серии друг на друге (новые + вернувшиеся)
function chartStacked(rows, aKey, bKey){
  if(!rows.length) return '<div class="empty">Данных за период нет</div>';
  const H=230, top=16, bottom=H-30;
  const max=Math.max(1,...rows.map(r=>r[aKey]+r[bKey]));
  const bw=(752-44)/rows.length, w=Math.min(bw*0.62,46);
  const bars=rows.map((r,i)=>{
    const x=44+bw*i+(bw-w)/2, sc=(bottom-top)/max;
    const ha=r[aKey]*sc, hb=r[bKey]*sc;
    return `<rect x="${x}" y="${bottom-hb}" width="${w}" height="${hb}" class="an-b2"><title>${mLabel(r.m)}: вернувшихся ${r[bKey]}</title></rect>
      <rect x="${x}" y="${bottom-hb-ha}" width="${w}" height="${ha}" class="an-b1"><title>${mLabel(r.m)}: новых ${r[aKey]}</title></rect>
      <text x="${x+w/2}" y="${H-10}" class="an-ax" text-anchor="middle">${mLabel(r.m)}</text>`;
  }).join('');
  return svgWrap(H, grid(max,top,bottom)+bars);
}

// Столбцы + линия поверх (звонки и конверсия; когорты и процент возврата)
function chartBarsLine(rows, barKey, lineKey, lineMax=100){
  if(!rows.length) return '<div class="empty">Данных за период нет</div>';
  const H=230, top=16, bottom=H-30;
  const max=Math.max(1,...rows.map(r=>r[barKey]));
  const bw=(752-44)/rows.length, w=Math.min(bw*0.62,46);
  const bars=rows.map((r,i)=>{
    const x=44+bw*i+(bw-w)/2, h=r[barKey]*(bottom-top)/max;
    // неполный период — штриховкой: окно возврата ещё не истекло, цифра вырастет
    return `<rect x="${x}" y="${bottom-h}" width="${w}" height="${h}" class="an-b1${r.partial?' partial':''}">
        <title>${mLabel(r.m)}: ${r[barKey]}${r.partial?' (период не закрыт)':''}</title></rect>
      <text x="${x+w/2}" y="${H-10}" class="an-ax" text-anchor="middle">${mLabel(r.m)}</text>`;
  }).join('');
  const lineY = r => bottom-(r[lineKey]||0)*(bottom-top)/lineMax;
  const pts=rows.map((r,i)=>`${44+bw*i+bw/2},${lineY(r)}`).join(' ');
  // Цифру доли пишем прямо у точки: левая шкала отмеряет столбцы (штуки), а не проценты,
  // и без подписи линию приходится читать на глаз. У верхнего края подпись уводим под точку,
  // чтобы она не вылезала за пределы графика.
  const small = rows.length>12 ? ' sm' : '';
  const dots=rows.map((r,i)=>{
    const x=44+bw*i+bw/2, y=lineY(r), above = y-top>16;
    return `<circle cx="${x}" cy="${y}" r="3.5" class="an-dot">
      <title>${mLabel(r.m)}: ${r[lineKey]||0}%</title></circle>
      <text x="${x}" y="${above?y-9:y+16}" class="an-dotv${small}" text-anchor="middle">${r[lineKey]||0}%</text>`;
  }).join('');
  return svgWrap(H, grid(max,top,bottom)+bars+`<polyline points="${pts}" class="an-line"/>`+dots);
}

// Горизонтальные полосы — для списков (статусы, типы задач, админы)
function chartHBars(rows){
  if(!rows.length) return '<div class="empty">Данных за период нет</div>';
  const max=Math.max(1,...rows.map(r=>r.value));
  return `<div class="an-hb">`+rows.map(r=>`
    <div class="an-hb-row">
      <span class="an-hb-l">${esc(r.label)}</span>
      <span class="an-hb-t"><span class="an-hb-f ${r.cls||''}" style="width:${Math.max(2,r.value/max*100)}%"></span></span>
      <span class="an-hb-v">${esc(r.note||String(r.value))}</span>
    </div>`).join('')+`</div>`;
}

const kpi = (n,l,hint) => `<div class="kpi"${hint?` title="${esc(hint)}"`:''}><div class="n">${n}</div><div class="l">${l}</div></div>`;

// Строки с малым числом людей не показываем как выводы: на десятке человек проценты —
// случайность. Порог грубый, но спасает от уверенных заявлений на пустом месте.
const MIN_GROUP = 30;

let anLoaded=false;
async function loadAnalytics(){
  if(!anLoaded){ anLoaded=true; $('#anMonths').onchange=loadAnalytics; }
  const months=$('#anMonths').value;
  const r=await api('/api/analytics?months='+months);

  // с какого дня вообще есть чем мерить работу программы
  const p=r.program;
  $('#anSince').innerHTML = p.started
    ? `Программой пользуются с <b>${fmtDate(p.started)}</b> · сделано ${plural(p.calls,'отметка звонка','отметки звонка','отметок звонков')} по ${plural(p.clients,'клиенту','клиентам','клиентам')}`
    : 'Отметок звонков пока нет — раздел «Работа программы» наполнится, когда админы начнут отмечать результаты.';

  // --- клиентская база ---
  const bm=r.base.by_month, last=bm[bm.length-1];
  const newSum=bm.reduce((s,x)=>s+x.new_clients,0), retSum=bm.reduce((s,x)=>s+x.returning,0);
  const done=r.base.cohorts.filter(c=>!c.partial);
  const avgRet=done.length?Math.round(done.reduce((s,c)=>s+c.pct,0)/done.length):0;
  $('#anBaseKpis').innerHTML =
    kpi(newSum,'новых клиентов за период')+
    kpi(retSum,'визитов вернувшихся')+
    kpi(avgRet+'%','новых пришли снова','Доля новых клиентов, вернувшихся в салон в течение 60 дней после первого визита. Месяцы, где 60 дней ещё не прошли, не учитываются.')+
    kpi(last?last.clients:0,'клиентов в последнем месяце');
  $('#anNewRet').innerHTML = chartStacked(bm,'new_clients','returning')+
    `<div class="an-leg"><span><i class="an-b1"></i>новые</span><span><i class="an-b2"></i>вернувшиеся</span></div>`;
  const ST={active:'Активные',due:'Пора записать',churn:'Уходят',new:'Без визитов'};
  const stTotal=r.base.statuses.reduce((s,x)=>s+x.n,0)||1;
  $('#anStatus').innerHTML = chartHBars(r.base.statuses
    .sort((a,b)=>b.n-a.n)
    .map(s=>({label:ST[s.st]||s.st, value:s.n, cls:'st-'+s.st,
              note:`${s.n} · ${Math.round(s.n/stTotal*100)}%`})));

  // --- работа программы ---
  const c=r.crm;
  if(!c.called.people){
    $('#anCrmKpis').innerHTML='';
    ['anTypes','anCalls'].forEach(id=>
      $('#'+id).innerHTML='<div class="empty">Звонков за период не отмечено</div>');
    $('#anCaveat').innerHTML='';
    return;
  }
  $('#anCrmKpis').innerHTML =
    kpi(c.called.people,'обзвонено клиентов')+
    kpi(c.calls_total,'сделано звонков')+
    kpi(c.conv+'%','записались или согласились')+
    kpi(rub(c.called.revenue),'принесли обзвонённые','Сумма визитов тех, кто пришёл в течение 30 дней после звонка. Это факт прихода, а не заслуга звонка — часть этих людей вернулась бы и сама.');
  // Типы задач сравнимы между собой: обе стороны из числа обзвонённых, отбор одинаковый.
  // Строки с малым числом людей помечаем — на них выводы не строят.
  $('#anTypes').innerHTML = chartHBars(c.by_type.map(t=>({
    label:t.label, value:t.pct,
    cls: t.people<MIN_GROUP ? 'st-new' : (t.pct>=10?'st-active':'st-due'),
    note:`${t.pct}% · ${t.returned} из ${t.people}${t.people<MIN_GROUP?' · мало данных':''} · ${rub(t.revenue)}`
  })));
  $('#anCalls').innerHTML = chartBarsLine(c.by_month,'calls','conv')+
    `<div class="an-leg"><span><i class="an-b1"></i>отметок звонков</span><span><i class="an-lin"></i>записались, %</span></div>`;
  // Прямо на вкладке объясняем, почему здесь НЕТ цифры «программа принесла столько-то».
  // Без этого владелец решит, что её забыли посчитать, — а её честно посчитать нельзя.
  $('#anCaveat').innerHTML = `<b>Почему здесь нет цифры «программа принесла N рублей».</b>
    Чтобы её получить, нужно знать, сколько из этих людей вернулось бы и без звонка.
    Сравнивать с теми, кому не звонили, нельзя: движок снимает задачу, когда клиент
    записался сам, и в такой «контрольной» группе оказываются как раз те, кто вернулся
    своим ходом. Честный ответ даст только эксперимент — часть задач случайным образом
    помечать «не звонить» и через месяц сравнить группы.`;
}

// --- СКРИПТЫ (шаблоны сообщений) ---
// Хранилище текстов, которыми админы пишут клиентам. Категорий заранее нет: админ вписывает
// свою, и она сама попадает в фильтр и в подсказки. Основной сценарий — «Копировать»
// и вставить в мессенджер; из карточки клиента шаблон открывается уже с подставленным
// именем и мастером, с возможностью поправить текст перед копированием.
let scripts=[], scCats=[], scFilter='', scQuery='', scEditId=null, scLoaded=false, scUseId=null;

async function loadScripts(){
  const r=await api('/api/scripts'+(scFilter?'?category='+encodeURIComponent(scFilter):''));
  scripts=r.items; scCats=r.categories; scLoaded=true;
  renderScCats();
  renderScList();
}
function renderScCats(){
  const all=`<button class="sc-cat ${scFilter?'':'on'}" onclick="pickScCat('')">Все</button>`;
  $('#scCats').innerHTML = all + scCats.map(c=>
    `<button class="sc-cat ${scFilter===c.category?'on':''}" onclick="pickScCat('${q1(c.category)}')">${esc(c.category)} <span>${c.n}</span></button>`
  ).join('');
}
// Поиск фильтрует уже загруженный список на месте: шаблонов десятки, а не тысячи,
// и ходить за этим на сервер на каждую букву незачем.
function renderScList(){
  const q=scQuery.toLowerCase().trim();
  const list=q ? scripts.filter(s=>(s.title+' '+s.body).toLowerCase().includes(q)) : scripts;
  const box=$('#scList');
  if(!list.length){
    box.innerHTML = scripts.length
      ? '<div class="empty">Ничего не нашлось. Попробуйте другое слово или сбросьте категорию.</div>'
      : '<div class="empty">Шаблонов пока нет. Нажмите «Новый шаблон» — категорию можно вписать любую, она сама появится в фильтре.</div>';
    return;
  }
  box.innerHTML=list.map(s=>`<div class="sc-card">
    <div class="sc-hd">
      <div class="sc-t">${esc(s.title)}</div>
      ${s.category?`<span class="sc-tag">${esc(s.category)}</span>`:''}
      ${s.used_count?`<span class="sc-used">использован ${s.used_count}×</span>`:''}
    </div>
    <div class="sc-body">${esc(s.body)}</div>
    <div class="sc-acts">
      <button class="btn primary" onclick="copyScript(${s.id})">${ICON.copy}Копировать</button>
      <button class="btn" onclick="openScEdit(${s.id})">Изменить</button>
      <button class="btn" onclick="deleteScript(${s.id},'${q1(s.title)}')">Удалить</button>
    </div>
  </div>`).join('');
}
function pickScCat(c){ scFilter=c; loadScripts(); }
$('#scSearch').oninput=e=>{ scQuery=e.target.value; renderScList(); };

async function copyScript(id){
  const s=scripts.find(x=>x.id===id); if(!s) return;
  if(await copyText(s.body)){
    toast('Текст скопирован');
    api(`/api/scripts/${id}/used`,{method:'POST'}).catch(()=>{});  // счётчик не критичен
  } else toast('Не удалось скопировать — выделите текст вручную','bad');
}

// --- ИИ-помощник ---
// Показываем блок, только если на сервере есть ключ YandexGPT. Проверяем один раз
// за загрузку страницы: ключ в .env посреди рабочего дня не появляется.
let scAiOn=null;
async function checkScAi(){
  if(scAiOn!==null) return scAiOn;
  try{ scAiOn=(await api('/api/scripts/ai')).enabled; }catch{ scAiOn=false; }
  return scAiOn;
}
// Переписка с моделью живёт, пока открыта форма. На сервере её не храним: разговор
// нужен ровно для одного шаблона и заканчивается вместе с ним.
let scAiHistory=[];
function renderScAiLog(pending){
  const log=$('#scAiLog');
  $('#scAiReset').style.display = scAiHistory.length ? '' : 'none';
  log.innerHTML = scAiHistory.map((m,i)=>
    m.role==='user'
      ? `<div class="sc-msg me">${esc(m.text)}</div>`
      : `<div class="sc-msg ai">${esc(m.text)}<button type="button" class="sc-take" onclick="takeScAi(${i})">Вставить в шаблон</button></div>`
  ).join('') + (pending?'<div class="sc-msg ai pending">пишет…</div>':'');
  // именно 'flex', а не '': в стилях у блока display:none, и пустая строка вернула бы его
  log.style.display = (scAiHistory.length||pending) ? 'flex' : 'none';
  log.scrollTop = log.scrollHeight;
}
function takeScAi(i){
  const m=scAiHistory[i]; if(!m) return;
  $('#scBody').value=m.text;
  $('#scBody').focus();
  toast('Текст перенесён в шаблон');
}
function resetScAi(){
  scAiHistory=[];
  $('#scAiTask').value='';
  $('#scAiTask').placeholder='Опишите задачу: напр. «позвать на окрашивание тех, кто не был полгода»';
  $('#scAiNote').textContent='Ответ сразу попадёт в поле «Текст сообщения» ниже. Дальше можно просить правки словами или дописать руками.';
  renderScAiLog(false);
}
$('#scAiReset').onclick=resetScAi;
async function sendScAi(){
  const task=$('#scAiTask').value.trim();
  const note=$('#scAiNote'), b=$('#scAiGo');
  if(!task){ note.textContent='Напишите, что нужно'; return; }
  scAiHistory.push({role:'user',text:task});
  $('#scAiTask').value='';
  renderScAiLog(true);
  b.disabled=true;
  note.textContent='YandexGPT думает, это займёт несколько секунд…';
  try{
    const r=await api('/api/scripts/chat',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({messages:scAiHistory, title:$('#scTitle').value.trim()})});
    scAiHistory.push({role:'assistant',text:r.text});
    renderScAiLog(false);
    $('#scBody').value=r.text;   // свежий ответ сразу в поле шаблона
    $('#scAiTask').placeholder='Что поправить? напр. «короче», «убери про сертификат», «дай другой вариант»';
    note.textContent='Не то? Напишите, что поправить — он помнит разговор.';
  }catch(e){
    scAiHistory.pop();           // неудачную реплику из истории убираем, иначе она уедет в следующий запрос
    renderScAiLog(false);
    $('#scAiTask').value=task;   // и возвращаем текст в поле, чтобы не набирать заново
    note.textContent=e.message||'Не удалось сгенерировать';
  }
  b.disabled=false;
}
$('#scAiGo').onclick=sendScAi;
// Enter отправляет, Shift+Enter — перенос строки: в чате так привычнее
$('#scAiTask').onkeydown=e=>{ if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); sendScAi(); } };

// --- Создание и правка шаблона ---
function openScEdit(id){
  scEditId=id||null;
  const s=id?scripts.find(x=>x.id===id):null;
  $('#scEditTitle').textContent = s?'Изменить шаблон':'Новый шаблон';
  $('#scTitle').value=s?s.title:'';
  $('#scCategory').value=s?(s.category||''):'';
  $('#scBody').value=s?s.body:'';
  $('#scEditError').textContent='';
  $('#scCatList').innerHTML=scCats.map(c=>`<option value="${esc(c.category)}">`).join('');
  resetScAi();   // помощник — с чистого листа при каждом открытии формы
  checkScAi().then(on=>{ $('#scAi').style.display = on ? '' : 'none'; });
  $('#scEditModal').classList.add('open');
  $('#scTitle').focus();
}
function closeScEdit(){ $('#scEditModal').classList.remove('open'); scEditId=null; }
$('#scNew').onclick=()=>openScEdit(null);
$('#scEditModal').onclick=e=>{ if(e.target.id==='scEditModal') closeScEdit(); };
$('#scSave').onclick=async ()=>{
  const payload={title:$('#scTitle').value.trim(), category:$('#scCategory').value.trim(),
    body:$('#scBody').value.trim(), admin:currentAdmin()};
  const err=$('#scEditError'); err.textContent='';
  if(!payload.title){ err.textContent='Введите название'; return; }
  if(!payload.body){ err.textContent='Введите текст сообщения'; return; }
  const b=$('#scSave'); b.disabled=true;
  try{
    if(scEditId) await api(`/api/scripts/${scEditId}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    else await api('/api/scripts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    closeScEdit();
    toast(scEditId?'Шаблон обновлён':'Шаблон сохранён');
    await loadScripts();
  }catch(e){ err.textContent=e.message||'Не удалось сохранить'; }
  b.disabled=false;
};
async function deleteScript(id,title){
  if(!confirm(`Удалить шаблон «${title}»? Отменить это будет нельзя.`)) return;
  await api(`/api/scripts/${id}`,{method:'DELETE'});
  toast('Шаблон удалён');
  await loadScripts();
}

// --- Шаблон под конкретного клиента (из карточки) ---
// Подстановки раскрываем на клиенте: все нужные данные уже приехали вместе с карточкой.
function scFill(body){
  const d=drawerData; if(!d) return body;
  const c=d.client, s=d.stats;
  const next=(d.timeline||[]).filter(e=>e.kind==='visit' && e.status==='upcoming' && new Date(e.date)>=new Date())
    .sort((a,b)=>new Date(a.date)-new Date(b.date))[0];
  const vals={
    // в базе имя лежит целиком («Смирнова Елена»); в сообщении уместно одно слово
    'имя':   String(c.name||'').trim().split(/\s+/)[0] || 'клиент',
    'мастер': (s.masters[0] && s.masters[0].name!=='—' ? s.masters[0].name : (c.favorite_staff||'')),
    'услуга': next?.title || (s.services[0]?.name) || '',
    'дата':   next ? fmtDT(next.date) : '',
    'филиал': (c.branches&&c.branches.length?c.branches.join(', '):c.branch)||'',
  };
  // Метку могут написать в склонённом виде — и админ руками, и ИИ («запишем на {услугу}»).
  // Ловим по основе слова: нераспознанная метка уехала бы клиенту прямо в фигурных
  // скобках, а это худшее, что может случиться с сообщением.
  const STEMS=[[/^им[ея]/,'имя'],[/^мастер/,'мастер'],[/^услуг/,'услуга'],
               [/^дат/,'дата'],[/^филиал/,'филиал']];
  // незаполненную подстановку оставляем видимой — пусть админ заметит и допишет сам,
  // это лучше, чем отправить клиенту фразу с дырой в середине
  return body.replace(/\{([^}]+)\}/g, (m,k)=>{
    const key=k.trim().toLowerCase();
    const hit=STEMS.find(([re])=>re.test(key));
    const v=hit ? vals[hit[1]] : vals[key];
    return v ? v : m;
  });
}
async function openScUse(){
  if(!drawerClientId) return;
  if(!scLoaded) await loadScripts();
  scUseId=null;
  $('#scUseWho').textContent = $('#drawerName').textContent;
  $('#scUseBody').value='';
  renderScPick(null);
  $('#scUseModal').classList.add('open');
}
function closeScUse(){ $('#scUseModal').classList.remove('open'); }
$('#scUseModal').onclick=e=>{ if(e.target.id==='scUseModal') closeScUse(); };
function renderScPick(activeId){
  $('#scPick').innerHTML = scripts.length
    ? scripts.map(s=>`<button class="sc-chip ${s.id===activeId?'on':''}" onclick="useScript(${s.id})">${esc(s.title)}</button>`).join('')
    : '<div class="muted" style="font-size:12.5px">Шаблонов пока нет — заведите их на вкладке «Скрипты».</div>';
}
function useScript(id){
  const s=scripts.find(x=>x.id===id); if(!s) return;
  scUseId=id;
  $('#scUseBody').value=scFill(s.body);
  renderScPick(id);
}
$('#scCopyUse').onclick=async ()=>{
  const text=$('#scUseBody').value.trim();
  if(!text){ toast('Сначала выберите шаблон'); return; }
  if(await copyText(text)){
    toast('Текст скопирован — вставьте в мессенджер');
    if(scUseId) api(`/api/scripts/${scUseId}/used`,{method:'POST'}).catch(()=>{});
    closeScUse();
  } else toast('Не удалось скопировать — выделите текст вручную','bad');
};

// --- ДНИ РОЖДЕНИЯ ---
// Сверху — именинники выбранного дня (по умолчанию сегодняшнего), снизу — календарь.
// Заметка к ДР пишется заранее и лежит вечно: в день рождения клиента она сама всплывает
// в списке, чтобы админ не искал, что для человека готовили.
const MONTHS_RU = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
let bdToday=null;       // сегодня по данным сервера (Москва), чтобы не зависеть от часов ПК
let bdPickDate=null;    // день, выбранный в календаре (список под ним), null — не выбран
let bdCal={year:0,month:0};
let bdLoaded=false;

// 'YYYY-MM-DD' → «17 апреля 1985». Разбираем строку руками: new Date('YYYY-MM-DD')
// считается UTC-полночью и в минусовых поясах показал бы предыдущий день.
// Год 0000 означает «в YClients указаны только день и месяц» — тогда год не печатаем
// и возраст не считаем. Подставляем 2000 при разборе: годы 0–99 JS сам уводит в 1900-е.
const bdNoYear = s => String(s||'').startsWith('0000-');
const bdParse = s => { const [y,m,d]=String(s).split('-').map(Number); return new Date(y||2000,m-1,d); };
const fmtBd = s => !s ? '—' : bdParse(s).toLocaleDateString('ru-RU',
  bdNoYear(s) ? {day:'numeric',month:'long'} : {day:'numeric',month:'long',year:'numeric'});
const fmtBdShort = s => s ? bdParse(s).toLocaleDateString('ru-RU',{day:'numeric',month:'long'}) : '—';

// Давно ушедших сервер в календарь не отдаёт (порог в ответе — active_since). Подписываем,
// сколько человек скрыто: иначе непонятно, куда делись именинники, которые тут были раньше.
const bdHiddenNote = r => r.hidden
  ? `скрыто ${plural(r.hidden,'клиент','клиента','клиентов')} без визитов с ${String(r.active_since||'').slice(0,4)} года`
  : '';

async function loadBday(){
  if(!bdLoaded){
    bdLoaded=true;
    $('#bdMonthSel').innerHTML = MONTHS_RU.map((m,i)=>`<option value="${i+1}">${m}</option>`).join('');
  }
  await loadBdayToday();
  await loadBdayMonth(bdCal.year, bdCal.month);
}

// Верхний блок — ВСЕГДА сегодняшние именинники. Их видно сразу при открытии вкладки,
// и они не подменяются датой, выбранной в календаре (та уезжает вниз).
async function loadBdayToday(){
  const r=await api('/api/birthdays');
  bdToday=r.today;
  if(!bdCal.year){ const [y,m]=r.date.split('-').map(Number); bdCal={year:y,month:m}; }
  $('#bdDayTitle').textContent = `Сегодня, ${fmtBdShort(r.date)}`;
  $('#bdSummary').innerHTML = [
    r.count ? `Именинников: <b>${plural(r.count,'клиент','клиента','клиентов')}</b>` : '',
    bdHiddenNote(r),
  ].filter(Boolean).join(' · ');
  $('#bdList').innerHTML = r.count
    ? r.items.map(bdRowHtml).join('')
    : '<div class="empty">Сегодня именинников нет. Ближайшие дни рождения — в календаре ниже.</div>';
}

// Строка именинника: только то, что нужно для поздравления — имя, телефон, дата, возраст
// и заметка. Визиты, деньги и история намеренно не дублируются: они на один клик дальше,
// в карточке клиента, а здесь сделали бы список длинным и нечитаемым.
function bdRowHtml(v){
  const br=(v.branches||[]).map(branchTag).join('');
  const turns = v.turns!=null && v.turns>0 && v.turns<120 ? `исполняется ${v.turns}` : '';
  return `<div class="bd-row">
    <div class="bd-who" onclick="openClient(${v.client_id})">
      <span class="ic">${ICON.cake}</span>
      <span class="nm">${v.do_not_call?ICON.ban:''}${v.name||'Без имени'}</span>${br}
      <span class="mt">${[v.phone||'—', fmtBdShort(v.birth_date), turns].filter(Boolean).join(' · ')}</span>
    </div>
    <div class="bd-note ${v.note?'':'blank'}" onclick="openBdNote(${v.client_id},'${q1(v.name)}','${q1(v.note)}')">${
      v.note ? `${esc(v.note)}${v.note_by?` <span class="bd-by">— ${esc(v.note_by)}</span>`:''}` : 'заметка ко дню рождения…'}</div>
  </div>`;
}

async function loadBdayMonth(year,month){
  const r=await api(`/api/birthdays/month?year=${year}&month=${month}`);
  bdCal={year:r.year,month:r.month};
  bdToday=r.today;
  $('#bdMonthSel').value=String(r.month);
  // Год выбирается из небольшого окна вокруг текущего: календарь ДР нужен, чтобы
  // планировать поздравления, а не листать историю.
  const [ty]=r.today.split('-').map(Number);
  $('#bdYearSel').innerHTML=[ty-1,ty,ty+1,ty+2].map(y=>`<option value="${y}">${y}</option>`).join('');
  $('#bdYearSel').value=String(r.year);

  // понедельник — первый столбец: getDay() отдаёт 0 для воскресенья
  const shift=(new Date(r.year,r.month-1,1).getDay()+6)%7;
  const total=Object.values(r.by_day).reduce((s,b)=>s+b.count,0);
  $('#bdMonthSummary').textContent = [
    total ? `${plural(total,'именинник','именинника','именинников')} в этом месяце`
          : 'В этом месяце именинников нет',
    bdHiddenNote(r),
  ].filter(Boolean).join(' · ');

  const cells=[];
  for(let i=0;i<shift;i++) cells.push('<div class="bd-cell empty"></div>');
  for(let d=1;d<=r.days;d++){
    const iso=`${r.year}-${String(r.month).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const b=r.by_day[d];
    const cls=['bd-cell'];
    if(b) cls.push('has');
    if(iso===r.today) cls.push('today');
    if(iso===bdPickDate) cls.push('sel');
    const hint=b?`${b.names.join(', ')}${b.count>b.names.length?` и ещё ${b.count-b.names.length}`:''}`:'';
    cells.push(`<div class="${cls.join(' ')}" onclick="pickBdayDay('${iso}')"${hint?` title="${hint.replace(/"/g,'&quot;')}"`:''}>
      <span class="d">${d}</span>
      ${b?`<span class="c${b.noted?' noted':''}">${b.count}</span>`:''}
    </div>`);
  }
  $('#bdGrid').innerHTML=cells.join('');
}

// Клик по дню календаря — список именинников этого дня ПОД календарём.
async function pickBdayDay(iso){
  bdPickDate=iso;
  const r=await api('/api/birthdays?date='+encodeURIComponent(iso));
  $('#bdPick').style.display='';
  $('#bdPickTitle').textContent = iso===r.today ? `Сегодня, ${fmtBdShort(iso)}` : fmtBd(iso);
  $('#bdPickSummary').innerHTML = [
    r.count ? `Именинников: <b>${plural(r.count,'клиент','клиента','клиентов')}</b>` : '',
    bdHiddenNote(r),
  ].filter(Boolean).join(' · ');
  $('#bdPickList').innerHTML = r.count
    ? r.items.map(bdRowHtml).join('')
    : '<div class="empty">В этот день именинников нет.</div>';
  const [y,m]=iso.split('-').map(Number);
  await loadBdayMonth(y,m);            // перерисовать, чтобы подсветилась выбранная клетка
  $('#bdPick').scrollIntoView({behavior:'smooth',block:'start'});
}
function clearBdayPick(){
  bdPickDate=null;
  $('#bdPick').style.display='none';
  loadBdayMonth(bdCal.year,bdCal.month);
}
function shiftBdMonth(delta){
  let y=bdCal.year, m=bdCal.month+delta;
  if(m<1){m=12;y--;} if(m>12){m=1;y++;}
  loadBdayMonth(y,m);
}
$('#bdPrev').onclick=()=>shiftBdMonth(-1);
$('#bdNext').onclick=()=>shiftBdMonth(1);
$('#bdMonthSel').onchange=e=>loadBdayMonth(bdCal.year,Number(e.target.value));
$('#bdYearSel').onchange=e=>loadBdayMonth(Number(e.target.value),bdCal.month);
$('#bdPickClear').onclick=clearBdayPick;

// --- Окно заметки ко дню рождения ---
let bdNoteFor=null;
function openBdNote(id,name,note){
  bdNoteFor={id,name};
  $('#bdNoteWho').textContent=name||'Клиент';
  $('#bdNoteText').value=note||'';
  $('#bdNoteModal').classList.add('open');
  $('#bdNoteText').focus();
}
function closeBdNote(){ $('#bdNoteModal').classList.remove('open'); bdNoteFor=null; }
$('#bdNoteModal').onclick=e=>{ if(e.target.id==='bdNoteModal') closeBdNote(); };
$('#bdNoteSave').onclick=async ()=>{
  if(!bdNoteFor) return;
  const {id}=bdNoteFor, note=$('#bdNoteText').value.trim();
  const b=$('#bdNoteSave'); b.disabled=true;
  try{
    await api(`/api/birthdays/${id}/note`,{method:'PUT',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({note,admin:currentAdmin()})});
    closeBdNote();
    toast(note?'Заметка сохранена':'Заметка убрана');
    // обновляем то, что сейчас на экране: оба списка ДР и/или открытую карточку клиента
    if(document.querySelector('.tab.active')?.dataset.view==='bday'){
      await loadBdayToday();
      if(bdPickDate) await pickBdayDay(bdPickDate);
      else await loadBdayMonth(bdCal.year,bdCal.month);
    }
    if(drawerClientId===id) renderDrawerBday(id);
  }catch(e){ toast('Не удалось сохранить: '+(e.message||''),'bad'); }
  b.disabled=false;
};

// Строка ДР в шапке карточки клиента: дата, сколько исполнится, заметка. Клик — окно заметки.
// Полоса скрыта, пока дата рождения не приехала из YClients (её тянет фоновый проход).
let drawerBday=null;
async function renderDrawerBday(id){
  const strip=$('#drawerBday');
  drawerBday=null; strip.style.display='none';
  let r;
  try{ r=await api(`/api/birthdays/${id}/note`); }catch{ return; }
  if(drawerClientId!==id) return;           // пока грузилось, открыли другого клиента
  if(!r.birth_date) return;
  drawerBday=r;
  const [by,bm,bd]=r.birth_date.split('-').map(Number);
  const now=new Date();
  const isToday = now.getMonth()+1===bm && now.getDate()===bd;
  let turns=now.getFullYear()-by;
  // ДР в этом году уже прошёл → следующий круглый возраст будет в следующем
  if(now.getMonth()+1>bm || (now.getMonth()+1===bm && now.getDate()>bd)) turns++;
  // года в карточке YClients может не быть — тогда про возраст молчим
  const age = by ? `<span class="ag">${isToday?'исполняется':'исполнится'} ${turns}</span>` : '';
  strip.style.display='';
  strip.innerHTML = `<span class="ic">${ICON.cake}</span>
    <span class="dt">${fmtBdShort(r.birth_date)}${isToday?' — сегодня':''}</span>
    ${age}
    <span class="nt ${r.note?'':'blank'}">${esc(r.note)||'заметки нет — добавить'}</span>`;
}
function openBdNoteFromDrawer(){
  if(!drawerClientId) return;
  openBdNote(drawerClientId, $('#drawerName').textContent, drawerBday?.note||'');
}

// --- ЛЕНТА КЛИЕНТА ---
let drawerClientId=null;
let drawerData=null;   // клиент + статистика + лента открытой карточки (нужны шаблонам)
async function toggleDnc(){
  if(!drawerClientId) return;
  const dt=$('#dncToggle');
  const turnOn = !dt.classList.contains('on');
  dt.disabled=true;
  try{
    await api(`/api/clients/${drawerClientId}/dnc`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({value:turnOn})});
    dt.classList.toggle('on',turnOn);
    dt.innerHTML = ICON.ban + 'Не беспокоить';
    $('#drawerDnc').style.display = turnOn ? '' : 'none';
    toast(turnOn?'Клиент отмечен «не беспокоить»':'Отметка снята');
    if(turnOn) loadTasks(); // задачи по нему сняты
  }catch(e){ toast('Не удалось сохранить'); }
  dt.disabled=false;
}
async function openClient(id){
  const {client:c, stats:s, timeline} = await api(`/api/clients/${id}/timeline`);
  // держим данные открытой карточки: по ним раскрываются подстановки в шаблонах сообщений
  drawerData = {client:c, stats:s, timeline};
  $('#drawerName').textContent = c.name || 'Без имени';

  const sb=$('#drawerStatus');
  sb.textContent = s.status_label;
  sb.className = 'status-badge st-'+s.status;

  // пометка «не беспокоить» + комментарий из карточки YClients (без нашего CRM-лога — он в ленте)
  drawerClientId = c.id;
  $('#drawerDnc').style.display = c.do_not_call ? '' : 'none';
  const cb=$('#drawerComment');
  const ownComment=(c.comment||'').split('——— Обзвон (CRM) ———')[0].trim();
  if(ownComment){cb.textContent=ownComment;cb.className='note-box'+(c.do_not_call?' dnc':'');cb.style.display='';}
  else cb.style.display='none';
  const dt=$('#dncToggle');
  dt.classList.toggle('on', !!c.do_not_call);
  dt.innerHTML = ICON.ban + 'Не беспокоить';
  for(const slug of Object.keys(LIST_UI)) renderListToggle(slug);
  $('#scDrawerBtn').innerHTML = ICON.msg + 'Шаблон';
  renderDrawerBday(c.id);

  // подзаголовок шапки: телефон, филиалы, статус визитов — одной строкой
  $('#drawerSub').innerHTML = [
    c.phone?`<a href="tel:+${String(c.phone).replace(/\D/g,'')}" class="phone">${c.phone}</a>`:'',
    (c.branches&&c.branches.length?c.branches.join(', '):c.branch)||'',
    s.total_visits?`${plural(s.total_visits,'визит','визита','визитов')} · ${rub(realSpentOf(c,s))}`:'',
  ].filter(Boolean).join('<span class="dsep">/</span>');

  // вкладки карточки: лента визитов открыта сразу, статистика и контакты — рядом
  document.querySelectorAll('.dtab').forEach(t=>t.onclick=()=>{
    document.querySelectorAll('.dtab').forEach(x=>x.classList.remove('active'));
    t.classList.add('active');
    document.querySelectorAll('.dpane').forEach(p=>p.classList.toggle('active', p.id==='pane-'+t.dataset.pane));
    $('#drawerBody').scrollTop=0;
  });
  document.querySelectorAll('.dtab').forEach((t,i)=>t.classList.toggle('active',i===0));
  document.querySelectorAll('.dpane').forEach(p=>p.classList.toggle('active',p.id==='pane-visits'));
  $('#drawerBody').scrollTop=0;

  // плитки статистики. Настоящая сумма трат (из YClients, с депозитами) если известна, иначе по визитам
  const realSpent = realSpentOf(c,s);
  const spentLabel = c.yc_spent!=null ? 'Потрачено (с депозитом)' : 'Потрачено';
  // визит = поход в салон; за один поход клиент берёт несколько услуг у разных мастеров
  const tiles = [
    ['Визитов' + (s.services_done>s.total_visits?` · ${s.services_done} услуг`:''), s.total_visits],
    ['Средний чек за визит', rub(s.avg_check)],
    [spentLabel, rub(realSpent)],
    ['Периодичность', s.avg_interval_days?'~'+Math.round(s.avg_interval_days)+' дн.':'—'],
    ['Не пришёл', s.no_show + (s.completion_rate!=null?` · ${s.completion_rate}% доходит`:'')],
    ['Не был', s.since_last_days!=null?s.since_last_days+' дн.':'—'],
  ];
  if(s.goods_spent) tiles.push(['На товары' + (s.goods_items?` · ${plural(s.goods_items,'покупка','покупки','покупок')}`:''), rub(s.goods_spent)]);
  if(c.yc_balance>0) tiles.push(['Остаток депозита', `<span style="color:var(--green)">${rub(c.yc_balance)}</span>`]);
  else if(c.yc_balance<0) tiles.push(['Долг (депозит в минусе)', `<span style="color:var(--red)">${rub(c.yc_balance)}</span>`]);
  $('#statTiles').innerHTML = tiles.map(([l,n])=>`<div class="stile"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('');

  // график по месяцам
  const maxM = Math.max(1,...s.months.map(m=>m.count));
  $('#monthChart').innerHTML = s.months.map(m=>`
    <div class="mbar" title="${m.label}: ${m.count}">
      <div class="mc">${m.count||''}</div>
      <div class="bar" style="height:${m.count/maxM*100}%;${m.count?'':'opacity:.25'}"></div>
      <div class="ml">${m.label}</div>
    </div>`).join('');

  // полный список мастеров/услуг, ранжированный по частоте, с долей визитов и полосой.
  // markTop — пометить первого (самого частого) как приоритетного
  const brk = (arr,withSum,markTop)=> arr.length? arr.map((x,i)=>`
    <div class="brk${markTop&&i===0?' top':''}">
      <div class="row1"><span class="nm">${x.name}${markTop&&i===0?' <span class="prio">приоритет</span>':''}</span><span class="v">${x.count}× · <b>${x.pct}%</b>${withSum?' · '+rub(x.sum):''}</span></div>
      <div class="bar"><div style="width:${x.pct}%"></div></div>
    </div>`).join('')
    : '<div class="muted" style="font-size:13px">Нет данных</div>';
  $('#statServices').innerHTML = brk(s.services,true,false);
  $('#statMasters').innerHTML = brk(s.masters,false,true);
  $('#cntServices').textContent = s.services.length||'';
  $('#cntMasters').textContent = s.masters.length? `${s.masters.length}${s.masters[0]&&s.masters[0].name!=='—'?' · '+s.masters[0].name:''}` : '';

  // товары: доля считается от денег, а не от числа покупок — админу важнее «на чём он тратит».
  // Дата последней покупки нужна, чтобы предложить расходник вовремя (шампунь кончился).
  const goods = s.goods||[];
  $('#statGoods').innerHTML = goods.length? goods.map(x=>`
    <div class="brk">
      <div class="row1"><span class="nm">${x.name}</span><span class="v">${x.count}× · <b>${rub(x.sum)}</b></span></div>
      <div class="bar"><div style="width:${x.pct}%"></div></div>
      <div class="gdate">последняя покупка: ${fmtDate(x.last)}</div>
    </div>`).join('')
    : '<div class="muted" style="font-size:13px">Товаров не покупал</div>';
  $('#cntGoods').textContent = goods.length? `${goods.length} · ${rub(s.goods_spent)}` : '';

  const topMaster = s.masters[0] && s.masters[0].name!=='—' ? `${s.masters[0].name} · ${s.masters[0].pct}%` : (c.favorite_staff||'—');
  $('#drawerInfo').innerHTML = [
    ['Приоритетный мастер', topMaster],
    ['Телефон', c.phone?`<a href="tel:+${String(c.phone).replace(/\D/g,'')}">${c.phone}</a>`:'—'],
    ['Филиал', (c.branches&&c.branches.length?c.branches.join(', '):c.branch)||'—'],
    ['Последний визит', daysAgoTxt(s.last_visit)],
    ['Прогноз следующего', fmtDate(s.predicted_next)],
    ['Персональная скидка', c.discount_pct ? `−${c.discount_pct}%` : '—'],
  ].map(([k,v])=>`<div><div class="k">${k}</div><div class="v">${v}</div></div>`).join('');

  const STAT={completed:'выполнен',upcoming:'предстоит',no_show:'не пришёл',cancelled:'отменён',unmarked:'не отмечен в YClients',birthday:'🎂 не визит'};

  // Один поход в салон = один блок. За визит клиент берёт несколько услуг у разных
  // мастеров, и каждая приезжает из YClients отдельной записью — раньше они шли
  // подряд, каждая со своей датой, и выглядели как четыре визита в один день.
  const dayOf = d => new Date(d).toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'});
  const fmtDay = d => new Date(d).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'2-digit'});
  const fmtTime = d => new Date(d).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
  const groups=[], byKey=new Map();
  for(const e of timeline){
    if(e.kind!=='visit'){ groups.push({kind:e.kind,date:e.date,ev:e}); continue; }
    const key=dayOf(e.date)+'|'+(e.status||'')+'|'+(e.branch||'');
    let g=byKey.get(key);
    if(!g){ g={kind:'day',date:e.date,status:e.status,branch:e.branch,items:[],sum:0}; byKey.set(key,g); groups.push(g); }
    g.items.push(e); g.sum+=e.cost||0;
    if(new Date(e.date)<new Date(g.date)) g.date=e.date;   // начало похода
  }
  groups.sort((a,b)=>new Date(b.date)-new Date(a.date));
  const trips=groups.filter(g=>g.kind==='day').length;

  $('#timeline').innerHTML = groups.map(g=>{
    if(g.kind==='day'){
      const rows=g.items.map(i=>`<div class="vrow">
          <span class="vn">${i.title}</span>
          <span class="vm">${i.staff||''}</span>
          <span class="vc">${i.cost?rub(i.cost):''}</span>
        </div>`).join('');
      return `<div class="ev visit">
        <div class="d">${fmtDay(g.date)}, ${fmtTime(g.date)}${g.branch?' · '+g.branch:''}${
          g.status!=='completed'?`<span class="pill">${STAT[g.status]||g.status}</span>`:''}</div>
        <div class="vsvc">${rows}</div>
        <div class="vsum">${g.items.length>1?plural(g.items.length,'услуга','услуги','услуг')+' · ':''}${rub(g.sum)}</div>
      </div>`;
    }
    const e=g.ev;
    if(g.kind==='call'){const R={booked:'записал',callback:'перезвонить',no_answer:'не ответил',refused:'отказ',no_calls:'просил не звонить',coming:'придёт',written:'фоллоу-ап после первого визита'};
      // фоллоу-ап новичку — это сообщение в мессенджер, а не звонок: в ленте так и подписываем
      const head = e.result==='written' ? 'Сообщение' : 'Звонок';
      return `<div class="ev call"><div class="d">${fmtDT(e.date)} · ${e.admin||''}</div><div class="t">${head}${e.result?` — ${R[e.result]||e.result}`:''}</div>${e.note?`<div class="s">«${e.note}»</div>`:''}</div>`;}
    if(g.kind==='selfbook')
      return `<div class="ev call"><div class="d">${fmtDT(e.date)}</div><div class="t">Записался без звонка</div><div class="s">Задача «${esc(e.type_label||'')}» снята: клиент записан мимо CRM${e.visit_date?' — на '+fmtDT(e.visit_date):''}</div></div>`;
    return `<div class="ev task"><div class="d">${fmtDT(e.date)}</div><div class="t">Задача: ${e.type_label} <span class="pill">${e.status}</span></div><div class="s">${e.reason||''}</div></div>`;
  }).join('') || '<div class="muted">Событий пока нет</div>';
  $('#cntTimeline').textContent = trips||'';

  $('#overlay').classList.add('open');$('#drawer').classList.add('open');
}
function closeDrawer(){$('#overlay').classList.remove('open');$('#drawer').classList.remove('open');}
$('#overlay').onclick=closeDrawer;

// --- ВЫБОРКИ ---
let segLoaded=false, segResults=[], segFilter={}, segServices=[];
const segExcluded=new Set();   // строки, вычеркнутые админом прямо в таблице выборки
async function loadSegments(){
  if(segLoaded) return; segLoaded=true;
  const [svcs,cats,goods] = await Promise.all([
    api(bp('/api/services-list')), api(bp('/api/service-categories')), api(bp('/api/goods-list')),
  ]);
  segServices = svcs;
  // Группы услуг = категории прайса YClients. Вложенности в YClients нет — список плоский.
  $('#segCategory').innerHTML = '<option value="">Все группы</option>' + cats.map(c=>
    `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('');
  renderServiceOptions();
  // Товар — комбобокс: можно выбрать из фактически проданных, а можно вписать часть
  // названия руками (сервер ищет по LIKE). В datalist value = чистое название, детали в label.
  $('#segGoodList').innerHTML = goods.map(g=>
    `<option value="${esc(g.title)}" label="${esc(g.purchases)}× · ${esc(g.clients)} клиентов"></option>`).join('');
}
// Услуги в выпадающем списке разложены по категориям прайса YClients — как в самом
// YClients. Выбранная группа сужает список до своих услуг, «Прочее» — то, чего в прайсе нет.
function renderServiceOptions(){
  const cat = $('#segCategory')?.value || '';
  const list = cat ? segServices.filter(s=>(s.category||'')===cat) : segServices;
  const byCat = new Map();
  for(const s of list){
    const k = s.category || 'Прочее (нет в прайсе)';
    if(!byCat.has(k)) byCat.set(k,[]);
    byCat.get(k).push(s.name);
  }
  const groups=[...byCat.entries()].sort((a,b)=>a[0].localeCompare(b[0],'ru'));
  $('#segService').innerHTML = '<option value="">Все услуги</option>' + groups.map(([g,names])=>
    `<optgroup label="${esc(g)}">` +
    names.sort((a,b)=>a.localeCompare(b,'ru')).map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('') +
    '</optgroup>').join('');
}
// Ручной полный проход по карточкам YClients. Инкрементальный идёт сам после каждого
// ночного синка — эта кнопка нужна, чтобы обновить разом всех, включая давно не заходивших.
async function syncComments(){
  const st=await api('/api/sync-comments/status');
  if(st.running){toast(`Уже идёт: проверено ${st.done} из ${st.total}`);return;}
  if(!confirm('Подтянуть комментарии, суммы и скидки из карточек всех клиентов YClients? Идёт в фоне, займёт до получаса.')) return;
  await api('/api/sync-comments?full=1',{method:'POST'});
  toast('Запущено в фоне — данные подтянутся постепенно');
}
let segPresetNew=false;
function currentFilter(){
  const f={};
  const source=$('#segSource').value; if(source)f.source=source;
  if(segPresetNew) f.preset='new';
  const cat=$('#segCategory').value.trim(); if(cat)f.category=cat;
  const service=$('#segService').value.trim(); if(service)f.service=service;
  const good=$('#segGood').value.trim(); if(good)f.good=good;
  const staff=$('#segStaff').value.trim(); if(staff)f.staff=staff;
  const from=$('#segFrom').value; if(from)f.from=from;
  const to=$('#segTo').value; if(to)f.to=to;
  const mv=$('#segMinVisits').value; if(mv&&(mv!=='1'||source))f.min_visits=mv;
  const sf=$('#segSpentFrom').value; if(sf&&Number(sf)>0)f.spent_from=sf;
  const st=$('#segSpentTo').value; if(st&&Number(st)>0)f.spent_to=st;
  const cm=$('#segComment').value.trim(); if(cm)f.comment=cm;
  const dnc=$('#segDnc').value; if(dnc)f.dnc=dnc;
  const dep=$('#segDeposit').value; if(dep)f.deposit=dep;
  const dsc=$('#segDiscount').value; if(dsc)f.discount=dsc;
  const dscf=$('#segDiscountFrom').value; if(dscf&&Number(dscf)>0)f.discount_from=dscf;
  if(currentBranch) f.branch=currentBranch;
  return f;
}
function filterLabel(f){
  if(f.preset==='new') return 'NEW — первички (NPS)';
  const parts=[];
  if(f.source==='yandex_maps')parts.push('яндекс.карты');
  if(f.category)parts.push('группа «'+f.category+'»');
  if(f.service)parts.push('«'+f.service+'»');
  if(f.good)parts.push('товар «'+f.good+'»');
  if(f.staff)parts.push('мастер '+f.staff);
  if(f.from||f.to)parts.push(`${f.from||'…'}–${f.to||'…'}`);
  if(f.min_visits)parts.push('визитов≥'+f.min_visits);
  if(f.spent_from||f.spent_to)parts.push(`траты ${f.spent_from?rub(f.spent_from):'…'}–${f.spent_to?rub(f.spent_to):'…'}`);
  if(f.comment)parts.push('коммент «'+f.comment+'»');
  if(f.dnc==='only')parts.push('не беспокоить');
  if(f.deposit==='only')parts.push('депозитники');
  if(f.discount==='any')parts.push('со скидкой');
  if(f.discount==='none')parts.push('без скидки');
  if(f.discount_from)parts.push('скидка от '+f.discount_from+'%');
  return parts.join(', ')||'Все клиенты';
}
let segReq=0;
async function runSegment(){
  segFilter=currentFilter();
  const myReq=++segReq; // при автопоиске запросы идут часто — рисуем только ответ на последний
  const b=$('#segRun');b.textContent='Ищу…';b.disabled=true;
  const r = await api('/api/segments?'+new URLSearchParams(segFilter).toString());
  if(myReq!==segReq) return; // пришёл устаревший ответ — игнорируем
  b.textContent='Показать';b.disabled=false;
  segResults=r.clients;
  loadSourceCoverage();
  segExcluded.clear();               // новая выборка — вычеркнутые строки сбрасываем
  renderSegSummary();
  const tb=$('#segTable tbody');
  // одна строка = один человек: карточки филиалов склеены, суммы сложены
  tb.innerHTML = r.clients.map(c=>{
    const br=(c.branches&&c.branches.length>1)?c.branches.map(branchTag).join(''):branchTag(c.branch);
    return `<tr class="crow" onclick="openClient(${c.id})">
      <td title="${(c.comment||'').replace(/"/g,'&quot;')}">${c.do_not_call?ICON.ban:''}${c.name||'—'}${br}${listTags(c.lists)}${discTag(c.discount)}${depTag(c.deposit_balance)}</td>
      <td class="phone">${c.phone||'—'}</td>
      <td><b>${c.match_visits}</b></td>
      <td>${c.total_visits||0}</td>
      <td><b>${rub(c.real_spent)}</b></td>
      <td>${rub(c.match_spent)}</td>
      <td title="Покупки товаров${segFilter.good?' по фильтру «'+segFilter.good+'»':''}">${c.goods_count?`${c.goods_count}× · ${rub(c.goods_spent)}`:'—'}</td>
      <td>${fmtDate(c.last_match)}</td>
      <td class="muted" style="font-size:12px">${(c.masters||'').split(',').slice(0,3).join(', ')}</td>
      <td class="tdadd">${addBtn(c.id)}${callsBtn(c.id,c.name)}</td>
      <td class="tdx"><button class="row-x" title="Вычеркнуть из выборки"
        onclick="event.stopPropagation();segExclude(${c.id})">✕</button></td>
    </tr>`;
  }).join('') || '<tr><td colspan="11" class="empty">Ничего не найдено под эти условия</td></tr>';
}
async function loadSourceCoverage(){
  try{
    const s=await api('/api/record-sources/status');
    $('#sourceCoverage').textContent = `Источники записей: ${s.known.toLocaleString('ru-RU')} из ${s.total.toLocaleString('ru-RU')}`
      +(s.unknown ? ` · у ${s.unknown.toLocaleString('ru-RU')} источник пока неизвестен` : '')
      +($('#segSource').value ? '. Учитываем хотя бы одну запись за всю историю, включая отмены и неявки.' : '');
  }catch{ $('#sourceCoverage').textContent=''; }
}
// Вычеркнуть человека из выборки перед созданием списка: фильтр может зацепить лишнего,
// а переписывать условия ради одного клиента долго. В список такие строки не попадут.
function segExclude(id){
  segExcluded.add(Number(id));
  const tb=$('#segTable tbody');
  [...tb.querySelectorAll('tr.crow')].forEach(tr=>{
    if(tr.getAttribute('onclick')===`openClient(${id})`) tr.remove();
  });
  renderSegSummary();
}
// Сводка считается по ОСТАВШИМСЯ строкам — иначе после вычёркивания цифры врали бы
function renderSegSummary(){
  const rows=segResults.filter(c=>!segExcluded.has(Number(c.id)));
  const sum=(f)=>rows.reduce((s,c)=>s+(Number(c[f])||0),0);
  const cut = segExcluded.size ? ` <span style="color:var(--muted)">· вычеркнуто ${segExcluded.size}</span>` : '';
  $('#segSummary').innerHTML = (segPresetNew
    ? `Первичек к обзвону: <b>${rows.length}</b> · принесли ${rub(sum('real_spent'))}`
    : `Найдено: <b>${plural(rows.length,'клиент','клиента','клиентов')}</b> · ${sum('match_visits')} совпадающих визитов · `
      + `по выборке ${rub(sum('match_spent'))} · всего потратили ${rub(sum('real_spent'))}`
      + (rows.filter(c=>!Number(c.real_spent)).length
          ? ` <span style="color:var(--amber)">· у ${rows.filter(c=>!Number(c.real_spent)).length} суммы нет в базе</span>`:'')
    ) + cut;
  $('#segToList').disabled = rows.length===0;
}
async function createListFromFilter(){
  if(segResults.length===segExcluded.size) return;
  const suggested='Обзвон: '+filterLabel(segFilter);
  const name=prompt('Название списка для обзвона:', suggested);
  if(!name) return;
  const assignee=prompt('Ответственный администратор (пусто — без ответственного):', currentAdmin()||'');
  if(assignee===null) return;
  try{
    const r=await api('/api/lists',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name,filter:segFilter,assignee,exclude_ids:[...segExcluded]})});
    toast(`Список «${name}» создан: ${r.members} клиентов${assignee.trim()?' · отв. '+assignee.trim():''}`);
    document.querySelector('[data-view="calls"]').click();
  }catch(e){toast('Не удалось создать список: '+(e.message||''),'bad');}
}
// --- Точечная сборка списка -------------------------------------------------
// Фильтры конструктора отвечают на «кого позвать по признаку», а этот блок — на
// «позвать вот этих конкретных». Клиенты копятся чипами и уходят одним списком.
const manPicked=new Map();
let manTimer;
$('#manSearch').oninput=e=>{clearTimeout(manTimer);manTimer=setTimeout(()=>manSuggest(e.target.value),250);};
async function manSuggest(q){
  const box=$('#manSuggest');
  if(!q.trim()){box.classList.remove('open');box.innerHTML='';return;}
  const list=await api('/api/client-search?q='+encodeURIComponent(q));
  box.classList.add('open');
  box.innerHTML = list.length ? list.map(c=>{
    const on=manPicked.has(c.id);
    return `<div class="vip-sug ${on?'added':''}" ${on?'':`onclick="manAdd(${c.id},'${q1(c.name)}','${q1(c.phone||'')}')"`}>
      <div>
        <div class="nm">${c.do_not_call?ICON.ban:''}${c.name||'Без имени'}${(c.branches||[]).map(branchTag).join('')}${discTag(c.discount)}</div>
        <div class="mt">${c.phone||'—'} · ${c.visits} визитов · последний ${fmtDate(c.last_visit)}${on?' · уже выбран':''}</div>
      </div>
      <div class="sp">${rub(c.spent)}</div>
    </div>`;
  }).join('') : '<div class="vip-sug" style="cursor:default"><div class="mt">Никого не найдено</div></div>';
}
function manAdd(id,name,phone){
  manPicked.set(id,{name,phone});
  $('#manSearch').value='';$('#manSuggest').classList.remove('open');
  renderManChips();
}
function manRemove(id){manPicked.delete(id);renderManChips();}
function renderManChips(){
  const box=$('#manChips');
  box.innerHTML=[...manPicked.entries()].map(([id,c])=>
    `<span class="man-chip">${c.name||'Без имени'}${c.phone?`<span class="sub">${c.phone}</span>`:''}
      <span class="x" onclick="manRemove(${id})" title="Убрать">✕</span></span>`).join('');
  $('#manActs').style.display = manPicked.size ? 'flex' : 'none';
  $('#manSummary').textContent = manPicked.size ? `Выбрано: ${plural(manPicked.size,'клиент','клиента','клиентов')}` : '';
}
$('#manClear').onclick=()=>{manPicked.clear();renderManChips();};
$('#manToList').onclick=async()=>{
  if(!manPicked.size) return;
  const name=prompt('Название списка для обзвона:','Точечный обзвон');
  if(!name) return;
  const assignee=prompt('Ответственный администратор (пусто — без ответственного):', currentAdmin()||'');
  if(assignee===null) return;
  try{
    const r=await api('/api/lists',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name,assignee,client_ids:[...manPicked.keys()]})});
    toast(`Список «${name}» создан: ${r.members} клиентов`);
    manPicked.clear();renderManChips();
    document.querySelector('[data-view="calls"]').click();
  }catch(e){toast('Не удалось создать список: '+(e.message||''),'bad');}
};

$('#segRun').onclick=runSegment;
$('#segToList').onclick=createListFromFilter;
// NEW — готовый пресет первичек для NPS-обзвона. Остальные фильтры продолжают работать
// поверх него (можно сузить филиалом, услугой или периодом первого визита).
$('#segNew').onclick=()=>{
  segPresetNew=!segPresetNew;
  $('#segNew').classList.toggle('on',segPresetNew);
  $('#segNewHint').classList.toggle('on',segPresetNew);
  clearTimeout(segTimer); runSegment();
};
// Автопоиск при вводе любого критерия (с задержкой), чтобы список появлялся сразу
let segTimer;
const segAuto=()=>{clearTimeout(segTimer);segTimer=setTimeout(runSegment,350);};
['segStaff','segFrom','segTo','segMinVisits','segSpentFrom','segSpentTo','segDiscountFrom','segComment','segGood'].forEach(id=>$('#'+id).addEventListener('input',segAuto));
['segFrom','segTo','segDnc','segDeposit','segDiscount','segService','segGood'].forEach(id=>$('#'+id).addEventListener('change',segAuto));
$('#segSource').addEventListener('change',()=>{
  const v=$('#segMinVisits');
  if($('#segSource').value && v.value==='1')v.value='0';
  else if(!$('#segSource').value && v.value==='0')v.value='1';
  segAuto();
});
// Группа услуг заодно сужает подсказки в поле «Услуга содержит»
$('#segCategory').addEventListener('change',()=>{renderServiceOptions();segAuto();});
$('#segReset').onclick=()=>{clearTimeout(segTimer);['segService','segStaff','segFrom','segTo','segComment','segDnc','segDeposit','segSpentFrom','segSpentTo','segDiscount','segDiscountFrom','segCategory','segGood','segSource'].forEach(id=>$('#'+id).value='');$('#segMinVisits').value='1';segPresetNew=false;$('#segNew').classList.remove('on');$('#segNewHint').classList.remove('on');$('#segSummary').textContent='';$('#sourceCoverage').textContent='';$('#segTable tbody').innerHTML='';$('#segToList').disabled=true;segResults=[];segExcluded.clear();renderServiceOptions();};

// --- Обновление ---
// Дёргаем ТОЛЬКО будущие записи (окно «сегодня → +180 дн», 3-6 секунд). Нужно, когда
// админ записал клиента прямо в YClients и хочет сразу убрать его из задач, не дожидаясь
// получасового крона. Полный синк (12 мес. истории, минуты, сводка в Telegram) остаётся
// за кроном в 08:00 — из интерфейса его больше не запустить случайно.
$('#syncBtn').onclick = async ()=>{
  const b=$('#syncBtn');b.textContent='Обновляю…';b.disabled=true;
  try{
    const r=await api('/api/sync-upcoming',{method:'POST'});
    if(r.skipped) toast('Демо-режим: обновлять нечего');
    else toast(`Обновлено: ${r.visits} записей${r.cancelled?`, отменено ${r.cancelled}`:''}`);
  }
  catch(e){toast('Не удалось обновить: '+(e.message||''),'bad');}
  b.textContent='Обновить';b.disabled=false;
  if($('.tab.active')?.dataset.view==='gifts') loadGifts(); else loadTasks();
};

// --- Запись к мастеру: события формы (каждый шаг подгружает следующий) ---
// Поля салона/мастера/услуги/даты живут внутри строк записи — обработчики вешаются в addBookRow()
$('#bookAdd').onclick = () => addBookRow();
$('#bookSubmit').onclick = submitBooking;
$('#bookJustMark').onclick = e=>{ e.preventDefault(); bookJustMark(); };
$('#bookModal').onclick = e=>{ if(e.target.id==='bookModal') closeBooking(); };

// --- Администраторы: события ---
$('#adminSel').onchange = ()=>{ localStorage.setItem('admin_name', $('#adminSel').value); };
$('#adminManage').onclick = openAdminModal;
$('#adminModal').onclick = e=>{ if(e.target.id==='adminModal') closeAdminModal(); };
$('#adminAdd').onclick = addAdmin;
$('#admLoadYc').onclick = loadYcAdmins;
$('#admImport').onclick = importYcAdmins;
$('#adminNewName').onkeydown = e=>{ if(e.key==='Enter'){ e.preventDefault(); addAdmin(); } };

// ═══ Тема «Стекло» (/?theme=glass) ════════════════════════════════════════════
// Вид из демо docs/demo/crm-glass.html. Стили — в app-glass.css; здесь то, что CSS
// не сделает: «План дня» и переключатель New / Обзвон / Deep Sleep на «Задачах» и раздел
// «Сегодня» на «Обзоре». В обычной теме ничего из этого не запускается.
const GLASS = document.documentElement.classList.contains('glass');
const nf = n => Math.round(n||0).toLocaleString('ru-RU');
const pct1 = v => (Math.round((v||0)*10)/10).toLocaleString('ru-RU',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';

// Задачи: слева «План дня», справа одна стеклянная карточка с вкладками. Узлы списков
// переносятся в неё как есть — с теми же id, поэтому вся прежняя логика работает без правок.
let taskTab = null;   // выбранная вкладка живёт до перезагрузки страницы, переживает перерисовки
function glassTasksLayout(){
  const view=$('#view-tasks');
  const wrap=document.createElement('div'); wrap.className='gl-tasks';
  wrap.innerHTML=`<aside class="card gl-plan" id="taskPlan"></aside>
    <div class="card gl-tmain"><div class="gl-tmain-h"><div><h3>Задачи на сегодня</h3>
      <p class="muted" id="taskSub"></p></div><div class="gl-seg" id="taskTabs"></div></div></div>`;
  const main=wrap.querySelector('.gl-tmain');
  const title=$('#taskList').previousElementSibling;          // «Задачи на сегодня» — заголовок теперь в карточке
  [$('#newSection'), $('#bdaySection'), title, $('#taskList'), $('#deepSection')].forEach(n=>main.appendChild(n));
  view.appendChild(wrap);
  $('#taskTabs').onclick=e=>{ const b=e.target.closest('[data-tt]'); if(!b) return; taskTab=b.dataset.tt; glassTabs(); };
  $('#taskPlan').onclick=e=>{ const r=e.target.closest('[data-tt]'); if(!r) return; taskTab=r.dataset.tt; glassTabs(); };
}
let glassCounts={new:0,call:0,deep:0};
function glassTabs(){
  const c=glassCounts;
  if(!taskTab) taskTab = c.new ? 'new' : c.call ? 'call' : c.deep ? 'deep' : 'call';
  $('#taskTabs').innerHTML=[['new','New'],['call','Обзвон'],['deep','Deep Sleep']].map(([k,l])=>
    `<button type="button" class="${k===taskTab?'on':''}" data-tt="${k}">${l} <i>${c[k]}</i></button>`).join('');
  // Вкладка New — и новички, и «поздравить с ДР»: обе задачи про письмо, не про звонок.
  const hasNew  = !!$('#newList')?.querySelector('.task');
  const hasBday = !!$('#bdayList')?.querySelector('.task');
  $('#newSection').style.display  = taskTab==='new' && (hasNew || !c.new) ? '' : 'none';
  $('#bdaySection').style.display = taskTab==='new' && hasBday ? '' : 'none';
  $('#taskList').style.display    = taskTab==='call' ? '' : 'none';
  $('#deepSection').style.display = taskTab==='deep' ? '' : 'none';
  if(taskTab==='new' && !c.new){
    $('#newSection').style.display='';
    $('#newList').innerHTML='<div class="empty">Новичкам и именинникам на сегодня всё написано.</div>';
    $('#bdaySection').style.display='none';
  }
  if(taskTab==='deep' && !c.deep) $('#deepList').innerHTML='<div class="empty">Спящих на сегодня нет.</div>';
}
async function glassTasks(counts,KL,newN,callN,deepN){
  glassCounts={new:newN,call:callN,deep:deepN};
  glassTabs();
  const who=currentAdmin();
  $('#taskSub').textContent=[who?'звонит '+who:'', currentBranch||'оба филиала'].filter(Boolean).join(' · ');
  // Сколько уже отработано сегодня — из той же сводки, что «Обзор»: спящие не входят ни туда, ни сюда
  let done=0; try{ done=(await api(bp('/api/stats'))).done_today||0; }catch{}
  const open=newN+callN, tot=done+open, p=tot?Math.round(done/tot*100):100;
  const rows=Object.entries(KL).filter(([k])=>k!=='deep_sleep').map(([k,l])=>{
    const n=counts[k]||0, tt=(k==='new_client'||k==='bday_congrats')?'new':'call';
    return `<li class="${n?'':'done'}" data-tt="${tt}"><span class="gl-ck">${ICON.check}</span><span class="t">${esc(l)}</span><b>${n||'готово'}</b></li>`;
  }).join('');
  $('#taskPlan').innerHTML=`<div class="gl-card-h"><div><h3>План дня</h3><p class="muted">Сначала новички и неявки, потом ритм</p></div>
      <span class="gl-tag">${done} из ${tot}</span></div>
    <div class="gl-progress"><div class="gl-bar"><i style="width:${p}%"></i></div><b>${p}%</b></div>
    <ul class="gl-checks">${rows}</ul>
    <p class="muted gl-note" data-tt="deep">${deepN?`Deep Sleep — ${plural(deepN,'человек','человека','человек')}, если останется время`:'Deep Sleep на сегодня разобран'}</p>`;
}

// Обзор: раздел «Сегодня» над календарём периода.
let ovLiveAnim=true;   // анимации — при открытии вкладки, а не на каждом тихом обновлении раз в 45 с
function glassOverviewLayout(){
  const box=document.createElement('div'); box.id='ovLive';
  const per=document.createElement('div'); per.className='section-title gl-per'; per.textContent='За период';
  const view=$('#view-overview'); view.prepend(per); view.prepend(box);
}
const glSpark = (vals,col,hi=7) => { const m=Math.max(1,...vals);
  return `<div class="gl-spark" style="--c:var(${col})">${vals.map((v,i)=>
    `<i class="${i>=vals.length-hi?'hi':''}" style="height:${Math.max(6,Math.round(v/m*100))}%;--d:${i*16}ms"></i>`).join('')}</div>`; };
const glDelta = (d,unit='') => d===0 ? `<span class="gl-delta flat">как вчера</span>`
  : `<span class="gl-delta ${d<0?'down':''}">${d>0?'+':'−'}${String(Math.abs(d)).replace('.',',')}${unit}</span>`;
function glArc(cx,cy,r,a0,a1){ const p=a=>[cx+r*Math.cos(a*Math.PI/180),cy+r*Math.sin(a*Math.PI/180)];
  const [x0,y0]=p(a0),[x1,y1]=p(a1); return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1-a0>180?1:0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; }
// Прогноз выручки на 30 дней. Жил в «Обзоре», с 27.10.2026 — в «Салоне»: «Обзор» видят админы,
// а деньги салона им видеть незачем (сервер прогноз в «Обзор» больше не отдаёт).
function glForecastHtml(f){
  const total=f.booked+f.rhythm, all=Math.max(1,f.booked+f.rhythm+f.risk);
  const part=[f.booked,f.rhythm,f.risk].map(v=>v/all*100);
  const vsFact=f.fact_prev30>0 ? Math.round((total/f.fact_prev30-1)*100) : null;
  return `<div class="card gl-fc"><div class="gl-card-h"><div><h3>Прогноз выручки · 30 дней</h3><p class="muted">записи и ритм постоянных клиентов</p></div></div>
    <div class="gl-fc-n"><b>${rub(total)}</b>${vsFact==null?'':`<span class="gl-delta ${vsFact<0?'down':''}">${vsFact>0?'+':vsFact<0?'−':''}${Math.abs(vsFact)}% к прошлым 30 дням</span>`}</div>
    <div class="gl-fc-labs">${part.map(v=>`<span style="flex-grow:${v}">${v>=6?Math.round(v)+'%':''}</span>`).join('')}</div>
    <div class="gl-fc-bar">${part.map((v,i)=>`<div class="gl-fc-seg s${i}" style="flex-grow:${v}"></div>`).join('')}</div>
    <div class="gl-fc-leg">
      <span title="Будущие записи в YClients; где цена в записи не указана — средний чек клиента"><i style="background:var(--blue)"></i>В записи <b>${rub(f.booked)}</b> · ${plural(f.booked_n,'запись','записи','записей')}</span>
      <span title="Записи нет, но по его обычному интервалу визит выпадает на ближайшие 30 дней"><i style="background:var(--amber)"></i>Ждём по ритму <b>${rub(f.rhythm)}</b> · ${plural(f.rhythm_n,'человек','человека','человек')}</span>
      <span title="Визит уже просрочен, но не больше чем на один обычный интервал — в итог не входит"><i style="background:var(--green)"></i>Под риском <b>${rub(f.risk)}</b> · ${plural(f.risk_n,'человек','человека','человек')}</span>
    </div>
    <div class="gl-fc-foot"><span>Факт за прошлые 30 дней<br><span class="muted">по закрытым визитам</span></span><b>${rub(f.fact_prev30)}</b></div></div>`;
}
async function loadOvLive(){
  const d=await api(bp('/api/overview/live')), t=d.tiles, s=d.series, pu=d.pulse;
  const where=currentBranch||'оба филиала';
  const conv=s.map(x=>x.calls?x.booked/x.calls:0);
  const tiles=[
    ['Звонков сегодня', nf(t.calls), glDelta(t.calls-t.calls_yesterday)+'<span class="gl-vs">к вчера</span>', `все админы · ${esc(where)}`, glSpark(s.map(x=>x.calls),'--blue')],
    ['Записано', nf(t.booked), glDelta(t.booked-t.booked_yesterday)+'<span class="gl-vs">к вчера</span>', 'записались после звонка', glSpark(s.map(x=>x.booked),'--green')],
    ['Конверсия', pct1(t.conversion), glDelta(Math.round((t.conversion-t.conversion_week)*10)/10,' п.п.')+'<span class="gl-vs">к неделе</span>', 'записей на звонок', glSpark(conv,'--accent')],
    ['Ждут перезвона', nf(t.waiting), `<span class="gl-delta warn">${t.next_callback?'ближ. '+t.next_callback:'сегодня больше нет'}</span>`, 'договорились о времени', glSpark(s.map(x=>x.cb),'--amber')],
  ].map(([l,n,dl,sub,sp])=>`<div class="card gl-tile"><div class="gl-lbl">${l}</div><div class="gl-num"><b>${n}</b>${dl}</div><div class="gl-sub">${sub}</div>${sp}</div>`).join('');

  const v=[pu.callback,pu.booked,pu.other], tot=v[0]+v[1]+v[2], GAP=16, span=180-GAP*2;
  let a=180; const arcs=['--amber','--green','--blue'].map((c,i)=>{ const len=tot?span*v[i]/tot:0, from=a; a+=len+GAP;
    return len>.5?`<path d="${glArc(100,100,78,from,from+len)}" style="stroke:var(${c})"/>`:''; }).join('');
  const pulse=`<div class="card gl-pulse"><div class="gl-card-h"><div><h3>Пульс недели</h3><p class="muted">чем заканчиваются звонки</p></div><span class="gl-tag">7 дней</span></div>
    <div class="gl-gauge"><svg viewBox="0 0 200 112" aria-hidden="true"><path class="track" d="M22 100 A78 78 0 0 1 178 100"/>${arcs}</svg>
      <div class="gl-g-c"><small>Конверсия в запись</small><b>${pct1(tot?pu.booked/tot*100:0)}</b></div></div>
    <ul class="gl-legend">
      <li><i style="background:var(--green)"></i>Записались<b>${nf(pu.booked)}</b></li>
      <li><i style="background:var(--amber)"></i>Перезвонить<b>${nf(pu.callback)}</b></li>
      <li><i style="background:var(--blue)"></i>Нет ответа и отказы<b>${nf(pu.other)}</b></li>
    </ul></div>`;

  $('#ovLive').className=ovLiveAnim?'anim':'';
  $('#ovLive').innerHTML=`<div class="section-title gl-today">Сегодня · обновляется само</div>
    <div class="gl-tiles">${tiles}</div><div class="gl-row2 solo">${pulse}</div>`;
  ovLiveAnim=false;
}

if(GLASS){ glassTasksLayout(); glassOverviewLayout(); }

// ═══ Раздел «Салон» — дашборд владельца ══════════════════════════════════════
// Выручка, записи и потери, вклад мастеров, направления, доход услуг в час, свободные окна
// недели и клиенты под эти окна. Сервер — /api/salon/*, описание — docs/salon-dashboard.md.
// Сводка и окна грузятся ОТДЕЛЬНО: окна считаются дольше и сводку держать не должны.
// Видят только владелец и управляющая. Сервер отвечает остальным 403, а api() принимает
// 403 за «сессия истекла» — поэтому салонные маршруты не трогаем, пока /api/me не сказал owner.
// В тихое обновление раз в 45 с раздел НЕ входит: запросы тяжёлые.
// Стоит после темы «Стекло» не случайно: glSpark, glArc, nf, pct1 — const, раньше них вызов упал бы.
const SL_BLOCKS = [['tl','Сегодня: лента дня мастеров'],['fc','Сегодня: прогноз выручки'],
  ['recs','Записи и отмены'],['rev','Выручка по дням'],['staff','Вклад мастеров'],
  ['dir','Направления'],['svc','Услуги'],['win','Свободные окна'],['src','Источники данных']];
const SL_SUM_BLOCKS = ['recs','rev','staff','dir','svc','src'];   // этим блокам нужна сводка; окнам — свой запрос
const SL_IDS = ['slTiles','slNote','slDays','slStaff','slDir','slSvc','slSrc'];
const SL_COLS = ['--blue','--green','--amber','--violet','--red','--accent','--muted'];   // доли бублика
const SL_LOST_HINT = 'Отмены учтены не полностью: запись, которую в YClients удалили задним числом, мы уже не видим — отмены ловим только в будущем окне синка.';
// «Сегодня» открывается первым: владелица заходит посмотреть, что в салоне прямо сейчас
const SL = { owner:false, blocks:{}, period:'today', from:'', to:'', seq:0, wseq:0, tseq:0, sum:null, win:null,
  today:null, fc:null, mSort:'revenue', mDir:-1, mAll:false, svc:'price', wtab:'gaps', open:null };

// Даты — московские дни YYYY-MM-DD, как у сервера; арифметику ведём по UTC, чтобы не зависеть от пояса браузера
const slYmd = d => d.toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'});
const slAdd = (ymd,n) => { const d=new Date(ymd+'T00:00:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); };
const slDow = ymd => ['вс','пн','вт','ср','чт','пт','сб'][new Date(ymd+'T00:00:00Z').getUTCDay()];
const slDM  = ymd => ymd.slice(8,10)+'.'+ymd.slice(5,7);
const slDT  = iso => iso ? new Date(iso).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'}) : '';
const slHm  = iso => new Date(iso).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'});
const slHours = min => (Math.round((min||0)/6)/10).toLocaleString('ru-RU')+' ч';   // 90 → «1,5 ч»
const slKey = m => m.company_id+':'+m.staff_id;   // мастер в двух салонах — две карточки с разными id
const slDash = (v,f) => v==null ? '<span class="muted">—</span>' : f(v);
const slDue = n => n==null ? '' : n>0 ? 'просрочено '+plural(n,'день','дня','дней')
  : n<0 ? 'срок через '+plural(-n,'день','дня','дней') : 'срок сегодня';

function slRange(p){
  const t=slYmd(new Date());
  if(p==='today') return [t,t];
  if(p==='7')  return [slAdd(t,-6),t];
  if(p==='30') return [slAdd(t,-29),t];
  if(p==='prev'){ const last=slAdd(t.slice(0,8)+'01',-1); return [last.slice(0,8)+'01',last]; }
  return [t.slice(0,8)+'01',t];   // «этот месяц» — с 1-го числа по сегодня, как по умолчанию на сервере
}
function slLoadPrefs(){
  let saved={}; try{ saved=JSON.parse(localStorage.getItem('sl.blocks')||'{}')||{}; }catch{}
  SL.blocks=Object.fromEntries(SL_BLOCKS.map(([k])=>[k, saved[k]!==false]));   // новое по умолчанию — показано
}
function slSavePrefs(){ try{ localStorage.setItem('sl.blocks',JSON.stringify(SL.blocks)); }catch{} }
const slApplyBlocks = () => document.querySelectorAll('#view-salon [data-blk]').forEach(n=>{
  n.style.display = SL.blocks[n.dataset.blk] ? '' : 'none'; });

function slSyncHead(){
  const live=SL.period==='today';
  $('#slPeriod').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.p===SL.period));
  $('#slFrom').value=SL.from; $('#slTo').value=SL.to;
  $('#slWhere').textContent=[currentBranch||'оба филиала', live?'вживую':`${slDM(SL.from)}–${slDM(SL.to)}`].join(' · ');
  $('#slToday').style.display=live?'':'none';
  $('#slPeriodView').style.display=live?'none':'';
  slRenderBranch();
}
// Салон кнопками «Все · Басков · Мытнинская» прямо в шапке раздела. Это тот же currentBranch,
// что у селекта «Все филиалы» в меню: переключили здесь — меню показывает то же, и наоборот.
function slRenderBranch(){
  const box=$('#slBranch'); if(!box) return;
  if(branchNames.length<2){ box.style.display='none'; return; }
  box.style.display='';
  box.innerHTML=[['','Все'],...branchNames.map(b=>[b,b])].map(([v,l])=>
    `<button type="button" data-br="${esc(v)}" class="${v===currentBranch?'on':''}">${esc(l)}</button>`).join('');
}
// Переключили период: «Сегодня» берёт журнал YClients, остальное — сводку из базы
const slLoadMain = () => SL.period==='today' ? slLoadToday() : slLoadSum();
// Перерисовка с сохранением горизонтальной прокрутки: на телефоне таблица шире экрана,
// и без этого каждый клик по заголовку отбрасывал бы её к началу.
function slPaint(box,html){
  const s=box.querySelector('.sl-scroll'), x=s?s.scrollLeft:0;
  box.innerHTML=html;
  const n=box.querySelector('.sl-scroll'); if(n) n.scrollLeft=x;
}
const slBusy = on => SL_IDS.forEach(id=>$('#'+id).classList.toggle('sl-busy',on));
const slClear = () => SL_IDS.forEach(id=>$('#'+id).innerHTML='');
const slCard = (title,sub,right,body) => `<div class="card sl-card"><div class="gl-card-h"><div><h3>${title}</h3>${sub?`<p class="muted">${sub}</p>`:''}</div>${right||''}</div>${body}</div>`;
const slNone = '<div class="empty">Данных за период нет</div>';

// ── загрузка ──
function loadSalon(){
  if(!SL.owner) return Promise.resolve();
  if(SL.period!=='custom') [SL.from,SL.to]=slRange(SL.period);   // вкладка могла простоять до полуночи
  slSyncHead(); slApplyBlocks();
  SL.win=null; SL.open=null; SL.today=null;   // окна и день зависят от филиала, а он мог смениться
  return Promise.all([slLoadMain(), SL.blocks.win ? slLoadWin() : null]);
}
async function slLoadSum(){
  if(!SL_SUM_BLOCKS.some(k=>SL.blocks[k])) return;   // все блоки сводки скрыты — запрос не нужен
  const seq=++SL.seq;   // быстрые клики по периодам: поздний ответ старого запроса не должен перекрыть новый
  slBusy(true);
  if(!SL.sum) $('#slTiles').innerHTML='<div class="empty">Загружаю…</div>';
  try{
    const d=await api(bp(`/api/salon/summary?from=${SL.from}&to=${SL.to}`));
    if(seq!==SL.seq) return;
    SL.sum=d;
  }catch(e){
    if(seq!==SL.seq) return;
    SL.sum=null; slBusy(false); slClear();
    $('#slTiles').innerHTML=`<div class="empty">Не получилось загрузить: ${esc(e.message)}</div>`;
    toast('Сводка не загрузилась: '+e.message,'bad');
    return;
  }
  slBusy(false);
  // ответ пришёл, но в нём не то, что описано в контракте, — не оставляем «Загружаю…» висеть молча
  try{ slRenderSum(); }
  catch(e){ console.error(e); slClear(); $('#slTiles').innerHTML='<div class="empty">Не получилось показать данные: сервер прислал неожиданный ответ</div>'; toast('Сводка пришла в неожиданном виде','bad'); }
}
async function slLoadWin(refresh){
  const seq=++SL.wseq, box=$('#slWin');
  if(SL.win) box.classList.add('sl-busy');
  else box.innerHTML=slCard('Свободные окна · неделя','','','<div class="empty">Загружаю расписание…</div>');
  try{
    const w=await api(bp('/api/salon/windows'+(refresh?'?refresh=1':'')));
    if(seq!==SL.wseq) return;
    SL.win=w;
  }catch(e){
    if(seq!==SL.wseq) return;
    box.classList.remove('sl-busy');
    toast('Окна не загрузились: '+e.message,'bad');
    if(!SL.win) box.innerHTML=slCard('Свободные окна · неделя','','',
      `<div class="empty">Не получилось загрузить: ${esc(e.message)}<br><button class="btn" id="slWinRetry" type="button" style="margin-top:12px">Повторить</button></div>`);
    return;
  }
  box.classList.remove('sl-busy');
  try{ slRenderWin(); }
  catch(e){ console.error(e); box.innerHTML=slCard('Свободные окна · неделя','','','<div class="empty">Не получилось показать окна: сервер прислал неожиданный ответ</div>'); toast('Окна пришли в неожиданном виде','bad'); }
}

// ── сводка ──
function slRenderSum(){
  const d=SL.sum; if(!d) return;
  slClear();
  const t=d.tiles;
  if(!t.records.value && !t.revenue.value){   // за период пусто — остальные блоки рисовать нечем, а источники покажем: видно, свежи ли данные
    $('#slTiles').innerHTML=slNone;
  }else{
    $('#slTiles').innerHTML=slTilesHtml(d);
    const un=t.unclosed&&t.unclosed.value;
    if(un>0) $('#slNote').innerHTML=`<p class="sl-note" data-blk="recs">Не закрыты в YClients: ${plural(un,'запись','записи','записей')} — в «Состоялись» и выручку не входят</p>`;
    $('#slDays').innerHTML=slDaysHtml(d);
    slRenderStaff();
    $('#slDir').innerHTML=slDirHtml(d);
    slRenderSvc();
  }
  $('#slSrc').innerHTML=slSrcHtml(d);
  slApplyBlocks();
}
// Дельта к прошлому периоду. inv — когда рост плох (потери): цвета меняются местами.
function slDelta(v,prev,inv,hint){
  if(!prev) return '';   // не с чем сравнивать
  const d=Math.round((v/prev-1)*100);
  const cls=d===0?'flat':((d>0)!==!!inv)?'':'down';
  return `<span class="gl-delta ${cls}" title="${esc(hint)}">${d===0?'без изменений':(d>0?'+':'−')+Math.abs(d)+'%'}</span><span class="gl-vs">к прошлому</span>`;
}
// За год в плитку просятся 365 столбиков — склеиваем соседние дни, иначе они вылезут за край
function slBucket(vals,max=36){
  if(vals.length<=max) return vals;
  const k=Math.ceil(vals.length/max), out=[];
  for(let i=0;i<vals.length;i+=k) out.push(vals.slice(i,i+k).reduce((a,b)=>a+b,0));
  return out;
}
const slTile = (blk,label,num,delta,sub,spark) =>
  `<div class="card gl-tile sl-tile" data-blk="${blk}"><div class="gl-lbl">${label}</div><div class="gl-num">${num}${delta}</div><div class="gl-sub">${sub}</div>${spark}</div>`;
function slTilesHtml(d){
  const t=d.tiles, S=d.series, p=d.period, r=t.revenue, l=t.lost, c=t.completed;
  const pp=`${slDM(p.prev_from)}–${slDM(p.prev_to)}`;
  const dl=(v,prev,inv,fmt)=>slDelta(v,prev,inv,`Прошлый период (${pp}): ${fmt(prev||0)}`);
  const sp=(k,col)=>glSpark(slBucket(S.map(x=>x[k]||0)),col,999);   // 999 — подсветить все столбики, а не последние семь
  return [
    slTile('recs','Все записи',`<b>${nf(t.records.value)}</b>`,dl(t.records.value,t.records.prev,false,nf),
      'без напоминаний о днях рождения',sp('records','--blue')),
    slTile('recs','Состоялись',`<b>${nf(c.value)}</b>`,dl(c.value,c.prev,false,nf),
      `${pct1(c.pct)} от записей`,sp('completed','--green')),
    slTile('recs','Потеряно',`<b class="sl-neg">${nf(l.value)}</b>`,dl(l.value,l.prev,true,nf),
      `<span class="sl-neg">${pct1(l.pct)} от записей</span><br>неявки ${nf(l.no_show)} · отмены ${nf(l.cancelled)}<span class="sl-help" title="${esc(SL_LOST_HINT)}">?</span>`,sp('lost','--red')),
    slTile('rev','Выручка',`<b>${rub(r.value)}</b>`,dl(r.value,r.prev,false,rub),
      `<span title="Прошлый период: ${esc(rub(r.avg_check_prev))}">средний чек ${rub(r.avg_check)} на поход</span>`
        +(r.goods>0?`<br>товары отдельно: ${rub(r.goods)}`:''),sp('revenue','--accent')),
  ].join('');
}

function slDaysHtml(d){
  const S=d.series||[]; if(!S.length) return '';
  const max=Math.max(1,...S.map(x=>x.revenue)), total=S.reduce((a,x)=>a+x.revenue,0);
  const peak=S.reduce((m,x)=>x.revenue>m.revenue?x:m,S[0]);
  const bars=S.map(x=>{
    const we=[0,6].includes(new Date(x.day+'T00:00:00Z').getUTCDay());   // выходные чуть светлее
    const tip=`${slDow(x.day)} ${slDM(x.day)} · ${rub(x.revenue)} · ${plural(x.records,'запись','записи','записей')}`;
    return `<i class="${we?'we':''}" data-tip="${esc(tip)}" title="${esc(tip)}" style="height:${x.revenue?Math.max(4,Math.round(x.revenue/max*100)):1}%"></i>`;
  }).join('');
  const axis=[...new Set([S[0].day,S[Math.floor(S.length/2)].day,S[S.length-1].day])].map(x=>`<span>${slDM(x)}</span>`).join('');
  // min-width: за три месяца столбики сузились бы в ниточки — на телефоне лучше прокрутка, чем каша
  return slCard('Выручка по дням',`${rub(total)} за ${plural(S.length,'день','дня','дней')}`,
    peak.revenue>0?`<span class="gl-tag">пик ${rub(peak.revenue)} · ${slDM(peak.day)}</span>`:'',
    `<div class="sl-scroll"><div class="sl-chart" style="min-width:${S.length*7}px"><div class="sl-bars">${bars}</div><div class="sl-axis">${axis}</div></div></div>`);
}

// Таблица мастеров: сортировка кликом по заголовку, «—» (нет расписания) всегда внизу
const SL_MCOLS = [['staff','Мастер'],['load_pct','Загрузка'],['avg_check','Ср. чек'],['repeat_pct','Повторные'],['revenue','Выручка']];
function slRenderStaff(){ if(SL.sum) slPaint($('#slStaff'),slStaffHtml(SL.sum)); }
function slStaffHtml(d){
  const ms=d.masters||[], k=SL.mSort, both=!currentBranch;
  if(!ms.length) return slCard('Мастера: вклад в выручку','','',slNone);
  const val=m=>k==='staff'?String(m.staff||'').toLowerCase():m[k];
  const rows=[...ms].sort((a,b)=>{
    const x=val(a), y=val(b);
    if(x==null&&y==null) return 0; if(x==null) return 1; if(y==null) return -1;
    return (typeof x==='string'?x.localeCompare(y,'ru'):x-y)*SL.mDir;
  });
  const th=SL_MCOLS.map(([key,l],i)=>`<th class="${i===0?'sl-who':i>1?'num':''}"><button type="button" class="sl-th${key===k?' on':''}" data-sort="${key}">${l}${key===k?(SL.mDir<0?' ↓':' ↑'):''}</button></th>`).join('');
  const tr=(SL.mAll?rows:rows.slice(0,10)).map(m=>{
    const lp=m.load_pct;
    const tip=m.work_hours!=null?`${nf(m.busy_hours)} ч занято из ${nf(m.work_hours)} ч смен`:'';
    return `<tr><td class="sl-who">${esc(m.staff)}${both?branchTag(esc(m.branch)):''}</td>
      <td>${lp==null?'<span class="muted">—</span>':`<span class="sl-bar m" title="${esc(tip)}"><i style="width:${Math.min(100,Math.max(0,lp))}%"></i></span>${Math.round(lp)}%`}</td>
      <td class="num">${slDash(m.avg_check,rub)}</td>
      <td class="num">${slDash(m.repeat_pct,v=>Math.round(v)+'%')}</td>
      <td class="num"><b>${rub(m.revenue)}</b> <span class="muted">${pct1(m.share)}</span></td></tr>`;
  }).join('');
  const more=ms.length>10?`<button class="btn sl-more" id="slMore" type="button">${SL.mAll?'Свернуть':'Показать всех · '+ms.length}</button>`:'';
  return slCard('Мастера: вклад в выручку','загрузка — доля занятых часов от смен по расписанию; повторные — клиенты, уже бывшие у этого мастера','',
    `<div class="sl-scroll"><table class="sl-t"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>${more}`);
}

// Бублик: дуги тем же glArc, что у «Пульса недели». Дуга в 360° схлопнулась бы в точку, поэтому потолок 359,9°
function slDirHtml(d){
  const dirs=(d.directions||[]).filter(x=>x.revenue>0);
  if(!dirs.length) return slCard('Выручка по направлениям','','',slNone);
  const tot=dirs.reduce((a,x)=>a+x.revenue,0), GAP=dirs.length>1?3:0;
  const col=i=>`var(${SL_COLS[i%SL_COLS.length]})`;
  let a=-90;
  const arcs=dirs.map((x,i)=>{
    const sweep=360*x.revenue/tot, from=a+GAP/2, len=sweep-GAP; a+=sweep;
    return len<.5?'':`<path d="${glArc(100,100,78,from,from+Math.min(len,359.9))}" style="stroke:${col(i)}"><title>${esc(x.name)} · ${rub(x.revenue)}</title></path>`;
  }).join('');
  const leg=dirs.map((x,i)=>`<li title="${esc(plural(x.records,'запись','записи','записей'))}"><i style="background:${col(i)}"></i><span>${esc(x.name)}</span><b>${rub(x.revenue)}</b><em>${pct1(x.share!=null?x.share:x.revenue/tot*100)}</em></li>`).join('');
  return slCard('Выручка по направлениям','по первой категории услуг в записи','',
    `<div class="sl-donut"><div class="sl-donut-g"><svg viewBox="0 0 200 200" aria-hidden="true">${arcs}</svg><div class="sl-donut-c"><small>всего</small><b>${rub(tot)}</b></div></div><ul class="sl-leg">${leg}</ul></div>`);
}

// Услуги: «цена» — сколько стоит, «в час» — сколько выручки приносит час работы мастера.
// Именно выручки, а не дохода салона: оплаты мастеру и материалов у нас нет (в рилсе они из
// Финтабло), и подпись «доход» обещала бы то, чего цифра не знает.
// В режиме «в час» худшие сверху, нижняя четверть красная: это услуги, на которых часы мастера работают хуже всего.
function slRenderSvc(){ if(SL.sum) $('#slSvc').innerHTML=slSvcHtml(SL.sum); }
function slSvcHtml(d){
  const list=d.services||[], hour=SL.svc==='hour';
  if(!list.length) return slCard('Услуги','','',slNone);
  const row=(s,v,max,txt,cls)=>`<div class="sl-svc ${cls||''}"><div class="sl-svc-h"><span class="sl-svc-n">${esc(s.service)}</span><b>${txt}</b></div>
    <div class="sl-bar"><i style="width:${v?Math.max(2,Math.round(v/max*100)):0}%"></i></div>
    <div class="sl-svc-m muted">${plural(s.records,'запись','записи','записей')} · выручка ${rub(s.revenue)}${s.avg_min?` · ${Math.round(s.avg_min)} мин`:''}</div></div>`;
  let rows;
  if(hour){
    const known=list.filter(s=>s.per_hour!=null).sort((a,b)=>a.per_hour-b.per_hour);
    const max=Math.max(1,...known.map(s=>s.per_hour)), red=Math.floor(known.length/4);
    rows=known.map((s,i)=>row(s,s.per_hour,max,rub(s.per_hour)+'/ч',i<red?'bad':''))
      .concat(list.filter(s=>s.per_hour==null).map(s=>row(s,0,1,'нет длительности','none'))).join('');
  }else{
    const sorted=[...list].sort((a,b)=>(b.avg_price||0)-(a.avg_price||0)), max=Math.max(1,...sorted.map(s=>s.avg_price||0));
    rows=sorted.map(s=>row(s,s.avg_price||0,max,rub(s.avg_price))).join('');
  }
  const seg=`<div class="gl-seg sl-seg" id="slSvcMode"><button type="button" data-sv="price" class="${hour?'':'on'}">Цена услуги</button><button type="button" data-sv="hour" class="${hour?'on':''}">Выручка в час</button></div>`;
  return slCard('Услуги','топ-15 по выручке, только записи из одной услуги','',
    `${seg}<p class="muted sl-svc-hint">${hour?'сколько приносит час работы мастера, до оплаты мастеру и материалов — сначала самые слабые':'средняя цена записи, сначала дорогие'}</p>${rows}`);
}

function slSrcHtml(d){
  const s=d.sources||{}, known=s.durations_known_pct;
  const li=(n,iso)=>`<li><span>${n}</span><b>${iso?slDT(iso):'нет данных'}</b></li>`;
  const warn=known!=null&&known<90
    ? `<p class="sl-warn">Длительность записей известна у ${Math.round(known)}% — загрузка мастеров и доход в час дозаполнятся после ночного синка.</p>` : '';
  return slCard('Источники данных','откуда цифры и насколько они свежие','',
    `<ul class="sl-src">${li('YClients — последний синк',s.yclients_synced_at)}${li('Расписание мастеров — обновлено',s.schedule_updated_at)}</ul>${warn}`);
}

// ── сегодня: день салона вживую ──
// Журнал YClients, а не наша база: запись, отмена и закрытый визит видны сразу. Пока вкладка
// открыта, день перечитывается раз в минуту; толчок от сервера (вебхук YClients или действие
// в CRM) — сразу. Сервер сам держит журнал не дольше минуты, так что лишних походов в YClients нет.
const SL_ST = {done:'пришёл',now:'сейчас у мастера',waiting:'впереди',late:'время прошло, визит не закрыт',no_show:'не пришёл'};
const SL_ST_COL = {done:'--green',now:'--blue',waiting:'--violet',late:'--amber',no_show:'--red'};
const slMin = s => { const [h,m]=String(s).split(':').map(Number); return h*60+(m||0); };

async function slLoadToday(refresh){
  const seq=++SL.tseq, box=$('#slToday');
  if(!SL.today) box.innerHTML='<div class="empty">Загружаю день из YClients…</div>';
  try{
    // прогноз считается по нашей базе и от минуты к минуте почти не меняется — его не ждём
    const fc=SL.blocks.fc ? api(bp('/api/salon/forecast')).catch(()=>null) : null;
    const d=await api(bp('/api/salon/today'+(refresh?'?refresh=1':'')));
    if(seq!==SL.tseq) return;
    SL.today=d; SL.fc=await fc || SL.fc;
    if(seq!==SL.tseq) return;
  }catch(e){
    if(seq!==SL.tseq) return;
    if(!SL.today) box.innerHTML=`<div class="empty">Не получилось загрузить день: ${esc(e.message)}<br><button class="btn" id="slTodayRefresh" type="button" style="margin-top:12px">Повторить</button></div>`;
    else toast('День не обновился: '+e.message,'bad');
    return;
  }
  try{
    slPaint(box,slTodayHtml(SL.today)); slApplyBlocks();
    // На телефоне видна только часть ленты — при первом показе прокручиваем её к «сейчас»,
    // дальше slPaint сохраняет то место, куда владелица прокрутила сама
    const sc=box.querySelector('.sl-scroll'), nl=box.querySelector('.sl-tl-now');
    if(sc && nl && !sc.scrollLeft && sc.scrollWidth>sc.clientWidth)
      sc.scrollLeft=Math.max(0, nl.getBoundingClientRect().left-sc.getBoundingClientRect().left-sc.clientWidth/2);
  }
  catch(e){ console.error(e); box.innerHTML='<div class="empty">Не получилось показать день: сервер прислал неожиданный ответ</div>'; }
}
setInterval(()=>{
  if(SL.owner && SL.period==='today' && !document.hidden && $('#view-salon').style.display!=='none') slLoadToday();
},60000);

const slTTile = (label,num,sub,extra='') =>
  `<div class="card gl-tile sl-tile"><div class="gl-lbl">${label}</div><div class="gl-num">${num}</div><div class="gl-sub">${sub}</div>${extra}</div>`;
function slTodayHtml(d){
  const t=d.tiles, wh=d.webhook||{}, past=t.done+t.late+t.no_show;
  // «мгновенно» — только если YClients действительно присылает события; иначе честно говорим, как часто
  const whOn=wh.last_at && Date.now()-Date.parse(wh.last_at)<864e5;
  const head=`<div class="sl-live"><span class="sl-dot${LIVE.ok?' on':''}" id="slDot" title="Связь с сервером для мгновенных обновлений"></span>
    <div class="sl-live-t"><b>${slDow(d.day)} ${slDM(d.day)}, сейчас ${esc(d.now)}</b>
    <span class="muted">журнал YClients на ${slHm(d.updated_at)} · ${whOn?`обновляется мгновенно, последнее событие YClients в ${slHm(wh.last_at)}`:'обновляется раз в минуту — событий от YClients за сутки не было'}</span></div>
    <button class="btn" id="slTodayRefresh" type="button">${ICON.refresh}Обновить</button></div>`;
  const stack=['done','now','waiting','late','no_show'].map(k=>t[k]?`<i style="flex-grow:${t[k]};background:var(${SL_ST_COL[k]})" title="${SL_ST[k]}: ${t[k]}"></i>`:'').join('');
  const exp=t.revenue_done+t.revenue_expected, p=exp?Math.round(t.revenue_done/exp*100):0;
  const tiles=`<div class="sl-tiles">${[
    slTTile('Записей сегодня',`<b>${nf(t.records)}</b>`,`впереди ${nf(t.waiting)} · сейчас у мастеров ${nf(t.now)}`,
      t.records?`<div class="sl-stack">${stack}</div>`:''),
    slTTile('Пришли',`<b>${nf(t.done)}</b>`,(past?`${Math.round(t.done/past*100)}% от тех, чьё время прошло`:'пока никто')
      +(t.late?`<br><span class="sl-late">не закрыты в YClients: ${nf(t.late)}</span>`:'')),
    slTTile('Не пришли',`<b class="sl-neg">${nf(t.no_show)}</b>`,past?`${Math.round(t.no_show/past*100)}% от тех, чьё время прошло`:'пока никто'),
    slTTile('Выручка дня',`<b>${rub(t.revenue_done)}</b>`,`закрытые визиты · ещё ожидается ${rub(t.revenue_expected)}`
      +(t.avg_check?`<br>средний чек ${rub(t.avg_check)}`:''),
      `<div class="sl-prog" title="${p}% от выручки, ожидаемой за день"><i style="width:${p}%"></i></div>`),
  ].join('')}</div>`;
  return head+tiles
    +`<div data-blk="tl">${slTimelineHtml(d)}</div>`
    +(SL.fc?`<div data-blk="fc" class="sl-fc">${glForecastHtml(SL.fc)}</div>`:'');
}

// Лента дня: строка на мастера — смена светлым фоном, записи цветом по состоянию, блокировки
// («обучение», «под запись») серым, линия «сейчас». Клик по записи открывает карточку клиента.
function slTimelineHtml(d){
  const ms=d.masters||[], both=!currentBranch;
  if(!ms.length) return slCard('День мастеров','','','<div class="empty">Сегодня в расписании никого нет</div>');
  const lo=slMin(d.range.from), hi=slMin(d.range.to), span=Math.max(60,hi-lo), now=slMin(d.now);
  const px=m=>(Math.min(hi,Math.max(lo,m))-lo)/span*100;
  const pos=(a,b)=>`left:${px(a).toFixed(2)}%;width:${Math.max(.4,px(b)-px(a)).toFixed(2)}%`;
  const nowOn=now>lo && now<hi, nowX=px(now).toFixed(2);
  const hours=[]; for(let h=Math.ceil(lo/60);h<=Math.floor(hi/60);h++) hours.push(h);
  const axis=hours.map(h=>`<span style="left:${px(h*60).toFixed(2)}%">${h}</span>`).join('')
    +(nowOn?`<em style="left:${nowX}%">${esc(d.now)}</em>`:'');
  const rows=ms.map(m=>{
    const work=(m.work||[]).map(w=>`<i class="sl-tl-w" style="${pos(slMin(w.from),slMin(w.to))}"></i>`).join('');
    const items=(m.items||[]).map(it=>{
      const a=slMin(it.from), b=slMin(it.to), cls=it.kind==='block'?'block':it.state;
      const tip=it.kind==='block' ? `${it.from}–${it.to} · блокировка${it.note?': '+it.note:''}`
        : `${it.from}–${it.to} · ${it.client}${it.service?' · '+it.service:''}${it.cost?' · '+rub(it.cost):''} · ${SL_ST[it.state]||''}`;
      // имя влезает только в широкий блок; полное — в подсказке
      const label=it.kind==='visit' && px(b)-px(a)>6 ? esc(String(it.client||'').split(' ')[0]) : '';
      return `<button type="button" class="sl-tl-i s-${cls}" style="${pos(a,b)}" title="${esc(tip)}"${it.client_id?` data-cl="${it.client_id}"`:' disabled'}>${label}</button>`;
    }).join('');
    const st = m.now ? `сейчас: ${esc(m.now.client)} до ${esc(m.now.to)}`
      : m.next ? `дальше ${esc(m.next.from)} — ${esc(m.next.client)}`
      : m.free_left_min ? `свободно ${slHours(m.free_left_min)} до конца дня` : 'на сегодня всё';
    return `<div class="sl-tl-row"><div class="sl-tl-who"><b>${esc(m.staff)}</b>${both?branchTag(esc(m.branch)):''}<small class="${m.now?'on':''}">${st}</small></div>
      <div class="sl-tl-track">${work}${items}${nowOn?`<i class="sl-tl-now" style="left:${nowX}%"></i>`:''}</div>
      <div class="sl-tl-sum">${m.load_pct==null?'<span class="muted">—</span>':`<b>${m.load_pct}%</b>`}<small>${slHours(m.busy_min)} из ${slHours(m.work_min)}</small></div></div>`;
  }).join('');
  const busyNow=ms.filter(m=>m.now).length, freeLeft=ms.reduce((a,m)=>a+(m.free_left_min||0),0);
  const leg=['done','now','waiting','late','no_show'].map(k=>`<span><i style="background:var(${SL_ST_COL[k]})"></i>${SL_ST[k]}</span>`).join('')
    +'<span><i class="blk"></i>блокировка</span>';
  return slCard('День мастеров',`у клиента сейчас ${busyNow} из ${ms.length} · свободно до конца дня ${slHours(freeLeft)} (окна от часа)`,'',
    `<div class="sl-tl-leg">${leg}</div><div class="sl-scroll"><div class="sl-tl">
      <div class="sl-tl-row sl-tl-axisrow"><div></div><div class="sl-tl-axis">${axis}</div><div></div></div>${rows}</div></div>`);
}

// ── свободные окна ──
// Ближайшее окно мастера: первый день с окнами и первое окно этого дня
function slNearest(m){
  for(const c of (m.days||[])) if(c.gaps&&c.gaps.length) return {day:c.day,from:c.gaps[0].from,to:c.gaps[0].to,min:c.gaps[0].min};
  return null;
}
// Кнопка «В обзвон» ставит ручную задачу с окном: без окна (нет смен на неделе) предлагать нечего
// Окно мастера в атрибутах кнопки: «Записать» и «В обзвон» берут из них мастера, день и время
const slWinAttr = (m,win) => `data-m="${esc(slKey(m))}" data-day="${esc(win.day)}" data-from="${esc(win.from)}" data-to="${esc(win.to)}"`;
function slClientRow(c,m,win){
  const meta=[c.phone?esc(c.phone):'', slDue(c.overdue_days), c.visits_count?`визитов ${c.visits_count}`:'', c.avg_check?`чек ${rub(c.avg_check)}`:''].filter(Boolean).join(' · ');
  const call=c.in_tasks ? '<button class="btn sl-task" type="button" disabled>уже в задачах</button>'
    : !win ? '<button class="btn sl-task" type="button" disabled title="У мастера нет окон на этой неделе">нет окна</button>'
    : `<button class="btn sl-task" type="button" data-task="${c.id}" ${slWinAttr(m,win)}>В обзвон</button>`;
  // «Записать» — управляющая уже договорилась с клиентом и сразу ставит его в окно
  const book=win ? `<button class="btn primary sl-task" type="button" data-bookcl="${c.id}" data-name="${esc(c.name||'')}" ${slWinAttr(m,win)}>Записать</button>` : '';
  return `<div class="sl-cl"><div class="sl-cl-i"><button type="button" class="sl-nm" data-cl="${c.id}">${esc(c.name||'Без имени')}</button><div class="sl-cl-m">${meta}</div></div><div class="sl-cl-b">${book}${call}</div></div>`;
}
function slExpHtml(m,day){
  const c=(m.days||[]).find(x=>x.day===day)||{}, gaps=c.gaps||[], cl=m.clients||[];
  const win=gaps[0]?{day,from:gaps[0].from,to:gaps[0].to}:null;
  // каждое окно — кнопка записи: клиента выберут в форме, мастер, день и время уже стоят
  const chips=gaps.map(g=>`<button type="button" class="sl-chip" data-bookgap="1" ${slWinAttr(m,{day,from:g.from,to:g.to})}
    title="Записать клиента в это окно">${esc(g.from)}–${esc(g.to)}<small>${slHours(g.min)}</small><b>Записать</b></button>`).join('');
  return `<div class="sl-exp-h"><b>${esc(m.staff)}</b><span>${slDow(day)} ${slDM(day)}</span><span class="sl-chips">${chips}</span></div>`
    +(cl.length?`<div class="sl-exp-t muted">Кому предложить — у них подошёл срок визита к этому мастеру:</div>${cl.map(x=>slClientRow(x,m,win)).join('')}`
      :'<div class="sl-exp-t muted">Клиентов этого мастера, у которых подошёл срок визита, нет.</div>');
}
function slGridHtml(w){
  const ms=w.masters||[], days=w.days||[], both=!currentBranch;
  if(!ms.length) return '<div class="empty">На ближайшую неделю смен в расписании нет</div>';
  const head=`<tr><th class="sl-who">Мастер</th>${days.map((d,i)=>`<th${i?'':' class="today"'}>${slDow(d)}<small>${slDM(d)}</small></th>`).join('')}<th>Итого</th></tr>`;
  const rows=ms.map(m=>{
    const key=slKey(m), by=new Map((m.days||[]).map(c=>[c.day,c])), opened=SL.open&&SL.open.key===key;
    const cells=days.map(d=>{
      const c=by.get(d);
      if(!c||!c.work_min) return '<td><span class="sl-off" title="не работает">—</span></td>';
      if(!c.free_min) return '<td><span class="sl-zero" title="работает, окон нет">0</span></td>';
      const a=(.2+.65*Math.min(1,c.free_min/480)).toFixed(2);   // чем больше свободных часов, тем насыщеннее плашка
      const tip=(c.gaps||[]).map(g=>g.from+'–'+g.to).join(', ');
      return `<td><button type="button" class="sl-cell${opened&&SL.open.day===d?' on':''}" data-wc="${esc(key)}" data-wd="${esc(d)}" style="--a:${a}" title="${esc(tip)}">${slHours(c.free_min)}</button></td>`;
    }).join('');
    const exp=opened?`<tr class="sl-exp"><td colspan="${days.length+2}"><div class="sl-exp-in">${slExpHtml(m,SL.open.day)}</div></td></tr>`:'';
    return `<tr><td class="sl-who">${esc(m.staff)}${both?branchTag(esc(m.branch)):''}${m.specialization?`<small class="muted">${esc(m.specialization)}</small>`:''}</td>${cells}<td class="sl-sum">${m.free_min_total?slHours(m.free_min_total):'0'}</td></tr>${exp}`;
  }).join('');
  return `<table class="sl-t sl-grid"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
}
function slClientsHtml(w){
  const both=!currentBranch, groups=(w.masters||[]).filter(m=>(m.clients||[]).length);
  if(!groups.length) return '<div class="empty">Подходящих клиентов на этой неделе нет</div>';
  return groups.map(m=>{
    const near=slNearest(m);
    const when=near?`ближайшее окно: ${slDow(near.day)} ${slDM(near.day)} ${esc(near.from)}–${esc(near.to)} · ${slHours(near.min)}`:'окон на этой неделе нет';
    return `<div class="sl-grp"><div class="sl-grp-h"><b>${esc(m.staff)}</b>${both?branchTag(esc(m.branch)):''}<span class="muted">${when}</span></div>${m.clients.map(c=>slClientRow(c,m,near)).join('')}</div>`;
  }).join('');
}
function slRenderWin(){
  const w=SL.win, box=$('#slWin'); if(!w) return;
  const tt=w.totals||{}, tab=(k,l)=>`<button type="button" data-wt="${k}" class="${SL.wtab===k?'on':''}">${l}</button>`;
  const right=`<div class="sl-win-r"><span class="muted">обновлено ${slHm(w.updated_at)}</span><button class="btn" id="slWinRefresh" type="button">${ICON.refresh}Обновить окна</button></div>`;
  slPaint(box,slCard('Свободные окна · неделя',`окна от ${w.min_gap||60} мин: расписание мастеров минус все записи журнала, включая блокировки времени`,right,
    `<div class="sl-wtabs"><div class="gl-seg sl-seg">${tab('gaps',`Окна · ${nf((tt.free_min||0)/60)} ч`)}${tab('cl',`Клиенты · ${nf(tt.clients||0)}`)}</div></div>`
    +(SL.wtab==='cl'?`<div class="sl-clients">${slClientsHtml(w)}</div>`:`<div class="sl-scroll">${slGridHtml(w)}</div>`)));
  slFitExp();
}
// Раскрытая под строкой панель должна быть ровно в ширину видимой части таблицы, иначе при
// горизонтальной прокрутке (телефон) её содержимое уезжало бы вбок вместе с колонками
function slFitExp(){
  document.querySelectorAll('#slWin .sl-scroll').forEach(s=>{ if(s.clientWidth) s.style.setProperty('--slw',s.clientWidth+'px'); });
}
window.addEventListener('resize',slFitExp);

// Записать в окно: та же форма, что у админов, но мастер, день и время окна уже подставлены.
// Клиент — из строки под окном или (кнопка на самом окне) выбирается в форме поиском.
function slBook(btn){
  const m=(SL.win&&SL.win.masters||[]).find(x=>slKey(x)===btn.dataset.m); if(!m) return;
  const {day,from,to}=btn.dataset, cid=Number(btn.dataset.bookcl)||null;
  openBooking({
    client_id:cid, name:cid?btn.dataset.name:'', pick:!cid, from_salon:true, who:'Управляющая',
    prefill:{company_id:m.company_id, staff_id:m.staff_id, day, from, to},
    title:`${m.staff}, ${slDow(day)} ${slDM(day)}, окно ${from}–${to}`,
    // окно занято — перерисовываем окна и день: сервер уже сбросил свой кэш журнала
    onDone:()=>{ slLoadWin(); if(SL.period==='today') slLoadToday(); },
  });
  if(!cid) setTimeout(()=>$('#bookClientQ').focus(),50);
}
async function slAddTask(btn){
  const m=(SL.win&&SL.win.masters||[]).find(x=>slKey(x)===btn.dataset.m); if(!m) return;
  const id=Number(btn.dataset.task);
  btn.disabled=true;
  try{
    const r=await api('/api/salon/windows/task',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({client_id:id,staff:m.staff,day:btn.dataset.day,from:btn.dataset.from,to:btn.dataset.to})});
    for(const x of SL.win.masters) for(const c of (x.clients||[])) if(c.id===id) c.in_tasks=true;   // кэш окон живёт 10 минут — отмечаем сами
    toast(r.already?'Уже в задачах':'Добавлено в задачи','ok');
    slRenderWin();
  }catch(e){ toast('Не добавилось: '+e.message,'bad'); btn.disabled=false; }
}

// ── поповер «Показатели» и события ──
function slPop(open){
  const p=$('#slPop'); p.hidden=!open;
  $('#slGear').setAttribute('aria-expanded',open?'true':'false');
  if(open) p.innerHTML='<div class="sl-pop-h">Что показывать</div>'+SL_BLOCKS.map(([k,l])=>
    `<label><input type="checkbox" data-blk-t="${k}"${SL.blocks[k]?' checked':''}> ${l}</label>`).join('');
}
$('#slPop').addEventListener('change',e=>{
  const k=e.target.dataset.blkT; if(!k) return;
  SL.blocks[k]=e.target.checked; slSavePrefs(); slApplyBlocks();
  if(!SL.blocks[k]) return;
  // включили блок, для которого данные ещё не грузили (был скрыт при открытии вкладки)
  if(k==='win'){ if(!SL.win) slLoadWin(); }
  else if(k==='tl'||k==='fc'){ if(SL.period==='today') slLoadToday(); }
  else if(!SL.sum && SL.period!=='today') slLoadSum();
});
document.addEventListener('click',e=>{ if(!e.target.closest('.sl-gearbox')) slPop(false); });
document.addEventListener('keydown',e=>{ if(e.key==='Escape') slPop(false); });
$('#logoutBtn').onclick=async()=>{ try{ await fetch('/api/logout',{method:'POST'}); }catch{} location.reload(); };
function slDatesChanged(){
  const f=$('#slFrom').value, t=$('#slTo').value;
  if(!f||!t) return;
  if(f>t){ toast('Начало периода позже конца','bad'); $('#slFrom').value=SL.from; $('#slTo').value=SL.to; return; }
  SL.period='custom'; SL.from=f; SL.to=t;
  slSyncHead(); slLoadSum();
}
$('#slFrom').onchange=slDatesChanged;
$('#slTo').onchange=slDatesChanged;

$('#view-salon').addEventListener('click',e=>{
  const q=s=>e.target.closest(s); let b;
  if(q('#slGear')) return slPop($('#slPop').hidden);
  if((b=q('[data-p]'))){ SL.period=b.dataset.p; [SL.from,SL.to]=slRange(SL.period); slSyncHead(); return slLoadMain(); }
  if((b=q('[data-br]'))){
    if(b.dataset.br===currentBranch) return;
    currentBranch=b.dataset.br; $('#branchSel').value=currentBranch;   // меню слева показывает то же
    return loadSalon();   // всё в разделе — под выбранный салон: день, сводка, окна
  }
  if(q('#slTodayRefresh')) return slLoadToday(true);
  if((b=q('[data-sort]'))){
    const k=b.dataset.sort;
    if(SL.mSort===k) SL.mDir=-SL.mDir; else { SL.mSort=k; SL.mDir=k==='staff'?1:-1; }
    return slRenderStaff();
  }
  if(q('#slMore')){ SL.mAll=!SL.mAll; return slRenderStaff(); }
  if((b=q('[data-sv]'))){ SL.svc=b.dataset.sv; return slRenderSvc(); }
  if((b=q('[data-wt]'))){ SL.wtab=b.dataset.wt; return slRenderWin(); }
  if((b=q('[data-wc]'))){
    const same=SL.open&&SL.open.key===b.dataset.wc&&SL.open.day===b.dataset.wd;
    SL.open=same?null:{key:b.dataset.wc,day:b.dataset.wd};
    return slRenderWin();
  }
  if((b=q('[data-task]'))) return slAddTask(b);
  if((b=q('[data-bookgap],[data-bookcl]'))) return slBook(b);
  if((b=q('[data-cl]'))) return openClient(Number(b.dataset.cl));
  if(q('#slWinRefresh')) return slLoadWin(true);
  if(q('#slWinRetry')) return slLoadWin();
  if((b=q('[data-tip]'))) return toast(b.dataset.tip);   // на телефоне title не покажется — столбик подскажет тостом
});

// Вкладка появляется только у владельца. Любой сбой /api/me (старый сервер, нет сети, нет входа) —
// раздел просто не показывается, остальной интерфейс не страдает.
async function slInit(){
  slLoadPrefs();
  let me=null;
  try{ me=await api('/api/me'); }catch{ return; }
  if(me && me.auth) $('#logoutBtn').style.display='';   // без пароля (локально) выходить неоткуда
  if(!me || !me.owner) return;
  SL.owner=true;
  document.querySelector('.tab[data-view="salon"]').style.display='';
}
slInit();

// ═══ Мгновенные обновления ═══════════════════════════════════════════════════════
// Сервер держит с каждой открытой вкладкой одно соединение (/api/events) и «толкает» её, когда
// что-то изменилось: админ отметил звонок, в YClients появилась или отменилась запись, движок
// пересобрал задачи. Вкладка перечитывает свои данные тем же путём, что тихое обновление раз
// в 45 с, — оно остаётся страховкой на случай, если соединение оборвалось.
// Толчки пачкой (вебхук + перечитанная запись + задачи) собираем в одно обновление.
const LIVE = { es:null, ok:false, timer:null, types:new Set() };
function liveConnect(){
  if(!window.EventSource) return;
  const es=new EventSource('/api/events');
  LIVE.es=es;
  es.onopen=()=>{ LIVE.ok=true; slLiveDot(); };
  es.onerror=()=>{ LIVE.ok=false; slLiveDot(); };   // браузер переподключится сам (retry 5 с)
  es.addEventListener('change',e=>{
    let d={}; try{ d=JSON.parse(e.data); }catch{}
    LIVE.types.add(d.type||'crm');
    clearTimeout(LIVE.timer); LIVE.timer=setTimeout(liveApply,1200);
  });
}
function liveApply(){
  const types=LIVE.types; LIVE.types=new Set();
  const v=document.querySelector('.tab.active')?.dataset.view;
  if(v==='salon'){ slOnLive(types); return; }
  silentRefresh();   // задачи, обзвоны, обзор; сам не трогает экран, если админ что-то печатает
}
function slLiveDot(){ const d=$('#slDot'); if(d) d.classList.toggle('on',LIVE.ok); }
// «Салон»: журнал поменялся — день и окна; действие в CRM — отметки «уже в задачах» у окон
function slOnLive(types){
  if(!SL.owner || document.hidden) return;
  if(SL.period==='today' && (types.has('yc')||types.has('crm'))) slLoadToday();
  if(SL.blocks.win && SL.win) slLoadWin();
}
liveConnect();

// Старт
loadAdmins();
loadBranches();
// нужны listIds, чтобы кнопки ручных списков в карточке клиента знали своё состояние
for(const slug of Object.keys(LIST_UI)) loadList(slug);
loadTasks();

// ═══ Витрина для клиентов ════════════════════════════════════════════════════
// Мастера, их услуги, категории и цены — из YClients (только чтение). Здесь админ решает,
// что увидит клиент: показывать ли мастера, имя, специализацию, направление, текст
// «о мастере», фото, портфолио; и проверяет отзывы. Сервер — /api/vitrina/*, src/vitrina.js.
// cid — выбранный салон или 'all' (кнопка «Все»); mcid — салон карточки, открытой в редакторе
const VT = { meta:null, cid:null, mcid:null, sub:'staff', staff:[], master:null, busy:false };
const vtBranchName = (id) => VT.meta?.branches.find(b=>b.id===Number(id))?.name || '';

async function loadVitrina(){
  if(!VT.meta){
    VT.meta = await api('/api/vitrina/meta');
    let saved=null; try{ saved=localStorage.getItem('vt.branch'); }catch{}
    VT.cid = Number(saved) && VT.meta.branches.some(b=>b.id===Number(saved)) ? Number(saved) : 'all';
    if(VT.meta.portal_url){ $('#vtOpen').href=VT.meta.portal_url; $('#vtOpen').style.display=''; }
  }
  $('#vtBranch').innerHTML = [{id:'all',name:'Все'},...VT.meta.branches].map(b=>
    `<button class="vt-subtab${String(VT.cid)===String(b.id)?' active':''}" type="button" role="tab" data-vt-branch="${b.id}">${esc(b.name)}</button>`).join('');
  if(VT.sub==='staff') await vtLoadStaff(); else await vtLoadReviews();
  vtCountPending();
}

async function vtLoadStaff(){
  $('#vtStaff').innerHTML='<div class="empty">Загружаю мастеров из YClients…</div>';
  try{ VT.staff = await api('/api/vitrina/staff?company_id='+VT.cid); }
  catch(e){ $('#vtStaff').innerHTML=`<div class="empty">Не получилось загрузить мастеров: ${esc(e.message)}</div>`; return; }
  vtRenderStaff();
}

// Фото мастера: своё (загружено в CRM) → аватар YClients → буква имени
const vtPhoto = (m,cls) => m.avatar
  ? `<span class="${cls}"><img src="${esc(m.avatar)}" alt="" loading="lazy"></span>`
  : `<span class="${cls} vt-mono">${esc((m.name||'?').trim().charAt(0).toUpperCase())}</span>`;

// Мастера блоками по направлениям, в том же порядке, что фильтры на витрине;
// направления не из списка (по должности: «Мастер перманента», «Другие мастера») — в конце
function vtGroups(list){
  const order=VT.meta.directions, groups=new Map();
  for(const m of list){ if(!groups.has(m.direction)) groups.set(m.direction,[]); groups.get(m.direction).push(m); }
  const rank=d=>{ const i=order.indexOf(d); return i<0?order.length:i; };
  return [...groups].sort((a,b)=>rank(a[0])-rank(b[0]) || a[0].localeCompare(b[0],'ru'));
}
const vtPlural=(n,a,b,c)=>n%10===1&&n%100!==11?a:(n%10>=2&&n%10<=4&&(n%100<10||n%100>=20))?b:c;

function vtRenderStaff(){
  if(!VT.staff.length){
    $('#vtStaff').innerHTML='<div class="empty">В YClients нет мастеров в этом филиале.</div>';
    return;
  }
  const all = VT.cid==='all';
  // в «Все» мастер на витрине, если показан хотя бы в одном салоне
  const on = m => all ? m.branches.some(b=>b.visible) : m.visible;
  const shown = VT.staff.filter(on).length;
  // переключатели «показывать»: в «Все» — по одному на каждый салон человека
  const vis = m => (all ? m.branches : [{id:m.cid,sid:m.id,visible:m.visible,name:''}]).map(b=>`
        <label class="vt-vis" title="Показывать на витрине${b.name?' — '+esc(b.name):''}">
          <input type="checkbox" data-vt-visible="${b.sid}" data-vt-cid="${b.id}"${b.visible?' checked':''}> <span>${b.name?esc(b.name):(b.visible?'Показан':'Скрыт')}</span>
        </label>`).join('');
  const row = m => `
      <div class="vt-row${on(m)?'':' off'}" data-vt-master="${m.id}" data-vt-cid="${m.cid}" tabindex="0" role="button" aria-label="Открыть ${esc(m.name)}">
        ${vtPhoto(m,'vt-ph')}
        <div class="vt-main">
          <div class="vt-name">${esc(m.name)}${m.custom.name?`<span class="muted vt-yc">в YClients: ${esc(m.yc.name)}</span>`:''}</div>
          <div class="vt-spec">${esc(m.specialization||'—')}</div>
          <div class="vt-meta">
            ${!all&&m.also.length?`<span class="vt-also" title="Тот же мастер работает и там: фото, описание, работы и отзывы общие">+ ${esc(m.also.map(b=>b.name).join(', '))}</span>`:''}
            <span>${m.works} ${vtPlural(m.works,'работа','работы','работ')}</span>
            <span>${m.rating?'★ '+String(m.rating).replace('.',',')+' · '+m.reviews:'без оценок'}</span>
            ${m.pending?`<span class="vt-warn">${m.pending} на проверке</span>`:''}
            ${m.custom.photo?'':(m.avatar?'':'<span class="vt-warn">нет фото</span>')}
          </div>
        </div>
        <div class="vt-viss">${vis(m)}</div>
      </div>`;
  $('#vtStaff').innerHTML = `<div class="vt-sum muted">${all?'Все салоны: на':'На'} витрине ${shown} из ${VT.staff.length}. Нажмите на мастера, чтобы изменить данные и добавить работы.</div>
    ${vtGroups(VT.staff).map(([dir,ms])=>`
      <div class="vt-group"><span>${esc(dir)}</span><span class="muted">${ms.length}</span></div>
      <div class="card vt-list">${ms.map(row).join('')}</div>`).join('')}`;
}

async function vtToggleVisible(cid,sid,on){
  try{
    await api(`/api/vitrina/staff/${cid}/${sid}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible:on})});
    for(const m of [...VT.staff, ...(VT.master?[VT.master]:[])]){
      if(m.cid===cid && m.id===sid) m.visible=on;
      for(const b of (m.branches||[])) if(b.id===cid && b.sid===sid) b.visible=on;
    }
    vtRenderStaff();
    if(VT.master && $('#vtDrawer').classList.contains('open')) vtRenderMaster();
    toast(on?'Мастер показан на витрине':'Мастер скрыт с витрины','ok');
  }catch(e){ toast('Не сохранилось: '+e.message,'bad'); vtRenderStaff(); }
}

// --- редактор мастера ---
async function vtOpenMaster(cid,sid){
  VT.mcid=cid;
  $('#vtOverlay').classList.add('open'); $('#vtDrawer').classList.add('open');
  $('#vtName').textContent = VT.staff.find(x=>x.id===sid)?.name || '';
  $('#vtSub').textContent=''; $('#vtBody').innerHTML='<div class="empty">Загружаю…</div>';
  try{ VT.master = await api(`/api/vitrina/staff/${cid}/${sid}`); vtRenderMaster(); }
  catch(e){ $('#vtBody').innerHTML=`<div class="empty">${esc(e.message)}</div>`; }
}
function vtCloseMaster(){
  $('#vtOverlay').classList.remove('open'); $('#vtDrawer').classList.remove('open');
  VT.master=null;
  if($('#view-vitrina').style.display!=='none' && VT.sub==='staff') vtLoadStaff();
}

function vtRenderMaster(){
  const m=VT.master;
  $('#vtName').textContent=m.name;
  const shownIn=m.branches.filter(b=>b.visible).map(b=>b.name);
  $('#vtSub').innerHTML=`${esc(m.direction)}<span class="dsep">·</span>${shownIn.length?'на витрине: '+esc(shownIn.join(', ')):'<b>скрыт с витрины</b>'}`;
  const dirOpts = ['',...VT.meta.directions].map(d=>`<option value="${esc(d)}"${(m.custom.direction||'')===d?' selected':''}>${d?esc(d):'Определить автоматически'}</option>`).join('');
  const cats=[]; for(const s of m.services){ let c=cats.find(x=>x.n===s.category); if(!c) cats.push(c={n:s.category,items:[]}); c.items.push(s); }
  const price = s => (s.price_max>s.price_min?'от ':'')+Number(s.price_min||0).toLocaleString('ru-RU')+' ₽';
  const portalBase=(VT.meta.portal_url||'https://masters.prive7crm.ru').replace(/\/$/,'');
  const shareLinks=m.branches.filter(b=>b.visible).map(b=>{
    const url=`${portalBase}/m/${b.id}/${b.sid}`;
    const label=m.branches.length>1?`Ссылка для клиента · ${esc(b.name)}`:'Скопировать ссылку для клиента';
    return `<button class="btn" type="button" data-vt-copylink="${esc(url)}">${ICON.copy}${label}</button>`;
  }).join('');
  $('#vtBody').innerHTML=`
    <div class="vt-checks"><span>Показывать на витрине:</span>${m.branches.map(b=>`
      <label class="vt-check"><input type="checkbox" data-vt-visible="${b.sid}" data-vt-cid="${b.id}"${b.visible?' checked':''}> ${esc(b.name)}</label>`).join('')}</div>
    ${m.also.length?`<div class="vt-note vt-shared">Работает и на ${esc(m.also.map(b=>b.name).join(', '))}: фото, имя, описание, работы и отзывы <b>общие</b> — правка здесь видна в обоих салонах. «Показывать» — отдельно для каждого салона${m.also.some(b=>!b.visible)?' (там сейчас скрыт)':''}.</div>`:''}
    ${shareLinks?`<div class="vt-sec"><div class="eyebrow">Ссылка на витрину</div>
      <div class="vt-note muted">Клиент откроет карточку мастера: работы, цены, отзывы и кнопку «Позвонить».</div>
      <div class="vt-share">${shareLinks}</div></div>`:`<div class="vt-note muted">Чтобы дать клиенту ссылку, включите «Показывать» хотя бы в одном салоне.</div>`}

    <div class="vt-sec"><div class="eyebrow">Фото мастера</div>
      <div class="vt-photo">
        ${vtPhoto(m,'vt-ph-lg')}
        <div class="vt-photo-a">
          <label class="btn">Загрузить фото<input type="file" accept="image/*" id="vtfPhoto" hidden></label>
          ${m.custom.photo?`<button class="btn" type="button" id="vtPhotoReset">${m.yc.avatar?'Вернуть фото из YClients':'Убрать фото'}</button>`:''}
          <div class="muted vt-note">${m.custom.photo?'Загружено в CRM.':m.yc.avatar?'Сейчас — аватар из YClients.':'Фото нет: на витрине будет первая буква имени.'}
            Лучше вертикальное, лицо по центру, 4:5.</div>
        </div>
      </div></div>

    <div class="vt-sec"><div class="eyebrow">Как показать клиенту</div>
      <label class="fld">Имя<input id="vtfName" maxlength="60" value="${esc(m.custom.name)}" placeholder="${esc(m.yc.name)}"></label>
      <label class="fld">Специализация<input id="vtfSpec" maxlength="120" value="${esc(m.custom.specialization)}" placeholder="${esc(m.yc.specialization||'Например: Топ-мастер маникюра')}"></label>
      <label class="fld">Направление<select id="vtfDir">${dirOpts}</select></label>
      <label class="fld">О мастере<textarea id="vtfBio" rows="4" maxlength="1200" placeholder="${esc(m.yc.bio||'Опыт, на чём специализируется, что любит делать. 2–3 предложения.')}">${esc(m.custom.bio)}</textarea></label>
      <label class="fld">Порядок в списке<input id="vtfSort" type="number" min="0" step="1" value="${m.sort??''}" placeholder="по алфавиту"></label>
      <div class="muted vt-note">Пустое поле — берём из YClients (серым показано, что там сейчас).</div>
      <button class="btn primary" type="button" id="vtSave">Сохранить</button>
    </div>

    <div class="vt-sec"><div class="eyebrow">Портфолио · ${m.workList.length}</div>
      <label class="btn vt-add">Добавить работы<input type="file" accept="image/*" multiple id="vtfWorks" hidden></label>
      <span class="muted vt-note" id="vtUpNote">Можно выбрать несколько фото сразу. Перед загрузкой ужмём до 1600 px.</span>
      <div class="vt-works">${m.workList.map((w,i)=>`
        <div class="vt-work">
          <img src="${esc(w.src)}" alt="" loading="lazy">
          <input class="vt-cap" data-vt-cap="${w.id}" maxlength="120" value="${esc(w.caption)}" placeholder="Подпись, например «Нюд с укреплением»">
          <div class="vt-work-a">
            <button type="button" class="btn" data-vt-move="${w.id}" data-dir="-1"${i===0?' disabled':''} title="Левее">←</button>
            <button type="button" class="btn" data-vt-move="${w.id}" data-dir="1"${i===m.workList.length-1?' disabled':''} title="Правее">→</button>
            <button type="button" class="btn vt-del" data-vt-del="${w.id}">Удалить</button>
          </div>
        </div>`).join('') || '<div class="muted vt-note">Работ пока нет. На витрине будет «Мастер ещё не добавил работы».</div>'}</div>
    </div>

    <div class="vt-sec"><div class="eyebrow">Услуги и цены из YClients</div>
      ${cats.length?cats.map(c=>`<div class="vt-cat">${esc(c.n)}</div>${c.items.map(s=>`<div class="vt-svc"><span>${esc(s.title)}</span><span>${price(s)}</span></div>`).join('')}`).join('')
        :'<div class="muted vt-note">Услуг для онлайн-записи у мастера нет. Цены и услуги меняются в YClients.</div>'}
    </div>`;
}

// Фото ужимаем в браузере: телефонные снимки по 5–10 МБ витрине не нужны
async function vtShrink(file,max=1600){
  const url=URL.createObjectURL(file);
  try{
    const img=await new Promise((ok,bad)=>{ const i=new Image(); i.onload=()=>ok(i); i.onerror=()=>bad(new Error('не удалось открыть «'+file.name+'» — нужен JPEG, PNG или WebP')); i.src=url; });
    const k=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
    const c=document.createElement('canvas'); c.width=Math.round(img.naturalWidth*k); c.height=Math.round(img.naturalHeight*k);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    return await new Promise(ok=>c.toBlob(ok,'image/jpeg',0.86));
  } finally { URL.revokeObjectURL(url); }
}
async function vtUpload(url,file){
  const blob=await vtShrink(file);
  return api(url,{method:'POST',headers:{'Content-Type':'image/jpeg'},body:blob});
}

async function vtSaveMaster(){
  const m=VT.master, btn=$('#vtSave');
  btn.disabled=true;
  try{
    VT.master = await api(`/api/vitrina/staff/${VT.mcid}/${m.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      name:$('#vtfName').value, specialization:$('#vtfSpec').value,
      direction:$('#vtfDir').value, bio:$('#vtfBio').value, sort:$('#vtfSort').value===''?null:Number($('#vtfSort').value),
    })});
    vtRenderMaster(); toast('Сохранено, на витрине обновится сразу','ok');
  }catch(e){ toast('Не сохранилось: '+e.message,'bad'); btn.disabled=false; }
}

document.addEventListener('change',async e=>{
  const t=e.target;
  if(t.dataset && t.dataset.vtVisible) return vtToggleVisible(Number(t.dataset.vtCid),Number(t.dataset.vtVisible),t.checked);
  if(t.id==='vtRStatus') return vtLoadReviews();
  if(t.id==='vtfPhoto' && t.files[0]){
    try{ VT.master=await vtUpload(`/api/vitrina/staff/${VT.mcid}/${VT.master.id}/photo`,t.files[0]); vtRenderMaster(); toast('Фото обновлено','ok'); }
    catch(e){ toast('Фото не загрузилось: '+e.message,'bad'); }
  }
  if(t.id==='vtfWorks' && t.files.length){
    const files=[...t.files]; let done=0, failed=0;
    for(const f of files){
      $('#vtUpNote').textContent=`Загружаю ${done+failed+1} из ${files.length}…`;
      try{ VT.master=await vtUpload(`/api/vitrina/staff/${VT.mcid}/${VT.master.id}/works`,f); done++; }
      catch(e){ failed++; toast(e.message,'bad'); }
    }
    vtRenderMaster();
    toast(failed?`Загружено ${done}, не загрузилось ${failed}`:`Добавлено работ: ${done}`, failed?'bad':'ok');
  }
  if(t.dataset && t.dataset.vtCap){
    try{ await api('/api/vitrina/works/'+t.dataset.vtCap,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({caption:t.value})}); toast('Подпись сохранена','ok'); }
    catch(e){ toast('Подпись не сохранилась: '+e.message,'bad'); }
  }
});

document.addEventListener('click',async e=>{
  const el=e.target.closest('[data-vt-master],[data-vt],[data-vt-branch],#vtClose,#vtSave,#vtPhotoReset,[data-vt-move],[data-vt-del],[data-vt-review],[data-vt-copylink]');
  if(!el || e.target.closest('.vt-vis')) return;
  if(el.dataset.vtBranch){ VT.cid=el.dataset.vtBranch==='all'?'all':Number(el.dataset.vtBranch); try{localStorage.setItem('vt.branch',String(VT.cid));}catch{} return loadVitrina(); }
  if(el.dataset.vtMaster) return vtOpenMaster(Number(el.dataset.vtCid),Number(el.dataset.vtMaster));
  if(el.dataset.vt){
    VT.sub=el.dataset.vt;
    document.querySelectorAll('[data-vt]').forEach(b=>b.classList.toggle('active',b===el));
    $('#vtStaff').style.display=VT.sub==='staff'?'':'none';
    $('#vtReviews').style.display=VT.sub==='reviews'?'':'none';
    return VT.sub==='staff'?vtLoadStaff():vtLoadReviews();
  }
  if(el.id==='vtClose') return vtCloseMaster();
  if(el.id==='vtSave') return vtSaveMaster();
  if(el.dataset.vtCopylink){
    if(await copyText(el.dataset.vtCopylink)) toast('Ссылка скопирована — можно отправить клиенту','ok');
    else toast('Не удалось скопировать — скопируйте вручную из адресной строки витрины','bad');
    return;
  }
  if(el.id==='vtPhotoReset'){
    try{ VT.master=await api(`/api/vitrina/staff/${VT.mcid}/${VT.master.id}/photo`,{method:'DELETE'}); vtRenderMaster(); toast('Фото убрано','ok'); }
    catch(err){ toast(err.message,'bad'); }
    return;
  }
  if(el.dataset.vtMove){
    try{ await api('/api/vitrina/works/'+el.dataset.vtMove,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({move:Number(el.dataset.dir)})});
      VT.master=await api(`/api/vitrina/staff/${VT.mcid}/${VT.master.id}`); vtRenderMaster(); }
    catch(err){ toast(err.message,'bad'); }
    return;
  }
  if(el.dataset.vtDel){
    // подтверждение прямо на кнопке: второе нажатие в течение 3 секунд удаляет
    if(el.dataset.armed!=='1'){ el.dataset.armed='1'; el.textContent='Точно удалить?'; setTimeout(()=>{ if(el.isConnected){ el.dataset.armed=''; el.textContent='Удалить'; } },3000); return; }
    try{ await api('/api/vitrina/works/'+el.dataset.vtDel,{method:'DELETE'});
      VT.master=await api(`/api/vitrina/staff/${VT.mcid}/${VT.master.id}`); vtRenderMaster(); toast('Работа удалена','ok'); }
    catch(err){ toast(err.message,'bad'); }
    return;
  }
  if(el.dataset.vtReview) return vtSetReview(Number(el.dataset.vtReview),el.dataset.status);
});
document.addEventListener('keydown',e=>{
  if(e.key==='Enter' && e.target.dataset && e.target.dataset.vtMaster) vtOpenMaster(Number(e.target.dataset.vtCid),Number(e.target.dataset.vtMaster));
  if(e.key==='Escape' && $('#vtDrawer').classList.contains('open')) vtCloseMaster();
});
$('#vtOverlay').onclick=vtCloseMaster;

// --- отзывы ---
async function vtCountPending(){
  try{
    const list=await api(`/api/vitrina/reviews?company_id=${VT.cid}&status=pending`);
    $('#vtPending').textContent=list.length; $('#vtPending').style.display=list.length?'':'none';
  }catch{}
}
async function vtLoadReviews(){
  $('#vtRList').innerHTML='<div class="empty">Загружаю…</div>';
  let list;
  try{ list=await api(`/api/vitrina/reviews?company_id=${VT.cid}&status=${$('#vtRStatus').value}`); }
  catch(e){ $('#vtRList').innerHTML=`<div class="empty">${esc(e.message)}</div>`; return; }
  vtCountPending(); // счётчик «на проверке» мог устареть, пока вкладка была открыта
  const names=new Map(VT.staff.map(m=>[m.id,m.name]));
  const st={pending:'ждёт проверки',published:'опубликован',hidden:'скрыт'};
  $('#vtRList').innerHTML = list.length ? list.map(r=>`
    <div class="card vt-rev${r.rating<=3?' low':''}">
      <div class="vt-rev-h">
        <span class="vt-stars">${'★'.repeat(r.rating)}<span>${'★'.repeat(5-r.rating)}</span></span>
        <b>${esc(names.get(r.staff_id)||r.staff_name||'Мастер')}</b>
        <span class="muted">${new Date(r.created_at).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</span>
        <span class="pill">${st[r.status]||r.status}</span>${VT.cid==='all'?`<span class="muted">${esc(vtBranchName(r.company_id))}</span>`:''}
      </div>
      ${r.text?`<p class="vt-rev-t">${esc(r.text)}</p>`:'<p class="vt-rev-t muted">Без текста, только оценка</p>'}
      <div class="vt-rev-m">
        <span>Подпись: <b>${esc(r.author)}</b></span>
        ${r.phone10?`<span>Тел.: <a href="tel:+7${esc(r.phone10)}">+7 ${esc(r.phone10)}</a> ${r.verified?'<span class="vt-ok">визит к мастеру был</span>':'<span class="vt-warn">визит по номеру не найден</span>'}</span>`:'<span class="muted">телефон не оставлен</span>'}
        <span>${r.can_publish?'Клиент разрешил публикацию':'<b>Только для салона</b> — публиковать нельзя'}</span>
      </div>
      <div class="vt-rev-a">
        ${r.status!=='published'&&r.can_publish?`<button class="btn primary" type="button" data-vt-review="${r.id}" data-status="published">Опубликовать</button>`:''}
        ${r.status!=='hidden'?`<button class="btn" type="button" data-vt-review="${r.id}" data-status="hidden">${r.status==='published'?'Снять с витрины':'Скрыть'}</button>`:''}
        ${r.status==='hidden'?`<button class="btn" type="button" data-vt-review="${r.id}" data-status="pending">Вернуть на проверку</button>`:''}
      </div>
    </div>`).join('') : '<div class="empty">Здесь пусто.</div>';
}
async function vtSetReview(id,status){
  try{
    await api('/api/vitrina/reviews/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})});
    toast(status==='published'?'Отзыв опубликован':status==='hidden'?'Отзыв скрыт':'Отзыв вернулся на проверку','ok');
    vtLoadReviews(); vtCountPending();
  }catch(e){ toast(e.message,'bad'); }
}
