'use strict';

const loadGifts = (() => {
  const columns = {phone:$('#gfPhone'), name:$('#gfName'), surname:$('#gfSurname'), gift:$('#gfGift')};
  const upload=$('#gfUpload'), file=$('#gfFile'), panel=$('#gfImport'), body=$('#gfBody');
  const sheet=$('#gfSheet'), start=$('#gfStart'), save=$('#gfSave'), preview=$('#gfPreview');
  const hint=$('#gfHint'), error=$('#gfError'), sample=$('#gfSample');
  const picker=$('#gfPicker'), search=$('#gfSearch'), options=$('#gfOptions');
  let picking=null, searchId=0, searchTimer, choices=[];
  let saved=null, book=null, draft=null, previewRows=null, tab='appointments', generation=0, busy=false;
  const dateLabel = day => new Date(day+'T12:00:00+03:00').toLocaleDateString('ru-RU',{
    weekday:'long',day:'numeric',month:'long', timeZone:'Europe/Moscow'
  });
  const stamp = date => new Date(date).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'});
  function showError(text='') { error.textContent=text; error.hidden=!text; }
  function lock(value) {
    busy=value;
    upload.disabled=value || !saved;
    for(const input of panel.querySelectorAll('button,select,input')) input.disabled=value;
  }
  function row(r) {
    const method={manual:'выбран вручную',cleaned:'ФИО без пометок',exact:'по ФИО'}[r.method];
    const canChoose=(!book || draft) && r.reason && r.name && !r.phone;
    const name=esc(r.name || r.phone || 'Нет данных');
    const who=r.id ? `<button class="gf-person" data-client="${r.id}">${name}</button>` : `<b>${name}</b>`;
    return `<div class="gf-row${r.times?'':' gf-other'}">
      ${r.times?`<div class="gf-time">${r.times[0]}${r.times.length>1?`<small>и ${r.times.slice(1).join(', ')}</small>`:''}</div>`:''}
      <div class="gf-who">${who}<small>${esc(r.phone || '')}${method?' · '+method:''}</small>
      ${r.sourceName && r.sourceName!==r.name?`<small>В Excel · ${esc(r.sourceName)}</small>`:''}</div>
      <div>${r.times?`<span class="gf-branch">${esc(r.branch || 'Салон не указан')}</span>`:''}
        ${r.reason?`<span class="gf-reason">${esc(r.reason)}</span>`:''}
        ${canChoose?`<button class="btn gf-choose" data-pick="${r.index}">Выбрать клиента</button>`:''}
        ${(!book || draft) && r.manual?.length ? r.manual.map(m=>`<button class="btn gf-choose" data-undo="${m.index}">Отменить выбор · ${esc(m.name)}</button>`).join(''):''}
        ${r.visits>1?`<small>Повторный визит</small>`:''}</div>
      <div class="gf-note">${esc(r.gifts?.join(' · ') || r.gift || '')}</div>
    </div>`;
  }
  function draw() {
    const d=draft || saved;
    if (!d) return;
    $('#gfSubtitle').textContent=draft?'Предпросмотр · список ещё не сохранён':
      d.savedAt?`Список от ${stamp(d.savedAt)} · время по Москве`:'Ближайшие визиты по дням и салонам';
    if (!d.total) {
      body.innerHTML=`<div class="card gf-empty"><h2>Кому подготовить подарок?</h2>
      <p>Загрузите файл Excel (.xlsx) с телефонами клиентов. Можно добавить ФИО и подарок. Если телефона нет, CRM сверит ФИО без учёта порядка слов и служебных пометок. В разделе «Проверить» можно выбрать карточку вручную.</p>
      <p>CRM покажет дату, время и салон каждого визита. После синхронизации с YCLIENTS переносы и отмены учтутся автоматически.</p></div>`;
      return;
    }
    const appointments=d.appointments.filter(r=>!currentBranch || r.branch===currentBranch);
    const tabs=[['appointments','С записью',new Set(appointments.map(r=>r.id)).size],
      ['waiting','Без записи',d.waiting.length],['issues','Проверить',d.issues.length]];
    let html=`<div class="gf-tabs">${tabs.map(([key,title,n])=>`<button type="button" data-gf-tab="${key}" aria-pressed="${tab===key}">${title} <b>${n}</b></button>`).join('')}</div>
      <div class="gf-info">Сопоставлено строк · ${d.total-d.issues.length} из ${d.total}
      ${d.stats?.exact?' &nbsp; По ФИО · '+d.stats.exact:''}
      ${d.stats?.cleaned?' &nbsp; После очистки · '+d.stats.cleaned:''}
      ${d.stats?.manual?' &nbsp; Вручную · '+d.stats.manual:''}${d.duplicates?' &nbsp; Одинаковые клиенты объединены · '+d.duplicates:''}
      ${currentBranch?' &nbsp; '+(tab==='appointments'?'Визиты · '+esc(currentBranch):'Все филиалы'):''}</div>`;
    if (tab==='appointments') {
      const days=new Map();
      for (const r of appointments) {
        if (!days.has(r.day)) days.set(r.day,[]);
        days.get(r.day).push(r);
      }
      const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'});
      for (const [day,items] of days) {
        html+=`<div class="gf-date"><h2>${day===today?'Сегодня · ':''}${dateLabel(day)}</h2><span>${new Set(items.map(r=>r.id)).size} чел.</span></div>
          <div class="card gf-list">${items.map(row).join('')}</div>`;
      }
      if (!days.size) html+='<div class="empty">В выбранных филиалах нет предстоящих визитов.</div>';
    } else {
      const list=d[tab];
      if (list.length) html+=`<div class="card gf-list">${list.map(row).join('')}</div>`;
      else html+=`<div class="empty">${tab==='issues'?'Все строки сопоставлены.':'У всех найденных клиентов есть запись.'}</div>`;
    }
    if (body.innerHTML!==html) {
      const focused=document.activeElement?.dataset.gfTab;
      body.innerHTML=html;
      if(focused) body.querySelector('[data-gf-tab="'+focused+'"]')?.focus({preventScroll:true});
    }
  }
  function renderChoices(list) {
    choices=list;
    options.innerHTML=list.map((c,i)=>`<button class="btn" type="button" data-option="${i}">
      <b>${esc(c.name || 'Без имени')}</b>
      <small>${esc(c.phone || 'Нет телефона')} · ${esc(c.branches?.join(', ') || c.branch || 'Филиал не указан')} · № ${c.id}</small>
    </button>`).join('') || (search.value.trim() ? 'Клиенты не найдены' : 'Введите фамилию или телефон для поиска.');
  }
  function choose(index) {
    picking=(draft || saved).issues.find(item=>item.index===index);
    if(!picking) return;
    generation++;
    $('#gfPickerName').textContent=picking.name;
    $('#gfPickerHint').textContent='Сверьте телефон и нажмите на нужную карточку. '+
      (draft?'Выбор останется в предпросмотре до сохранения списка.':'Выбор сразу сохранится для обоих салонов.');
    search.value='';
    renderChoices(picking.candidates || []);
    picker.showModal();
  }
  $('#gfPickerClose').onclick=()=>picker.close();
  picker.onclose=()=>{clearTimeout(searchTimer); searchId++; picking=null; choices=[]; options.textContent='';};
  search.oninput=()=>{
    clearTimeout(searchTimer);
    const text=search.value.trim(), id=++searchId;
    const q=/^[+\d\s().-]+$/.test(text)?text.replace(/\D/g,'').slice(-10):text;
    if(!q) return renderChoices(picking.candidates || []);
    choices=[];
    if(q.length<2) { options.textContent='Введите хотя бы два символа.'; return; }
    options.textContent='Ищу…';
    searchTimer=setTimeout(async()=>{
      try {
        const list=await api('/api/client-search?q='+encodeURIComponent(q));
        if(id===searchId) renderChoices(list);
      } catch(e) { if(id===searchId) options.textContent=e.message; }
    },250);
  };
  options.onclick=e=>{
    const button=e.target.closest('[data-option]');
    const card=button && choices[Number(button.dataset.option)];
    if(!card || !picking || busy) return;
    const index=picking.index;
    picker.close();
    applyChoice(index,{id:card.id,phone:card.phone || ''});
  };
  async function applyChoice(index,choice) {
    if(busy || (book && !draft)) return;
    generation++; lock(true); showError();
    try {
      if(draft) {
        const next=previewRows.slice();
        next[index]={...next[index],choice};
        const result=await send('/api/gifts/preview','POST',next);
        previewRows=next;
        draft=result;
        updateSave();
      } else {
        saved=await api('/api/gifts/choice',{method:'PUT',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({revision:saved.revision,index,choice})});
      }
      const result=draft || saved;
      if(!choice) tab='issues';
      else if(!result.issues.length) tab=result.booked?'appointments':'waiting';
      draw();
      if(choice && result.issues.some(r=>r.index===index)) showError('Карточка изменилась. Выберите клиента заново.');
      else toast((choice?'Клиент выбран':'Выбор отменён')+(draft?' в предпросмотре':''));
    } catch(e) {
      showError(e.message);
      if(!draft && e.status===409) { lock(false); await load(); }
    } finally { lock(false); }
  }
  body.onclick=e=>{
    const button=e.target.closest('button');
    if(!button || busy) return;
    if(button.dataset.pick!==undefined) choose(Number(button.dataset.pick));
    if(button.dataset.undo!==undefined) applyChoice(Number(button.dataset.undo),null);
    if(button?.dataset.client) openClient(Number(button.dataset.client));
    if(button?.dataset.gfTab) { tab=button.dataset.gfTab; draw(); }
  };
  async function load() {
    if (busy || picker.open) return;
    if (book) { draw(); return; }
    const id=++generation;
    try {
      const data=await api('/api/gifts');
      if(id!==generation) return;
      saved=data; upload.disabled=false; draw();
      if(error.dataset.loading) { showError(); delete error.dataset.loading; }
    } catch (e) {
      if(id===generation) { showError('Не удалось обновить расписание. '+e.message); error.dataset.loading='1'; }
    }
  }
  const data = () => book[Number(sheet.value)].data;
  function rows() {
    const fields=Object.fromEntries(Object.entries(columns).map(([k,el])=>[k,Number(el.value)]));
    return GiftColumns.extract(data(),Number(start.value)-1,fields);
  }
  function resetPreview() {
    draft=previewRows=null; save.hidden=true; preview.hidden=false; showError();
    hint.textContent='На сервер попадут только выбранные столбцы.';
    try {
      const first=rows()[0];
      sample.textContent='Первая строка · '+[first.name,first.phone,first.gift].filter(Boolean).join(' · ');
    } catch { sample.textContent=''; }
    draw();
  }
  function selectSheet() {
    const matrix=data();
    const {start:index,fields}=GiftColumns.detect(matrix);
    start.value=index+1; start.max=matrix.length;
    const count=matrix.reduce((max,r)=>Math.max(max,r.length),0);
    const options=Array.from({length:Math.min(count,256)},(_,i)=>{
      const label=matrix[index-1]?.[i] || matrix[index]?.[i] || '';
      return `<option value="${i}">${i+1} · ${esc(String(label).slice(0,55))}</option>`;
    }).join('');
    for (const [key,el] of Object.entries(columns)) {
      el.innerHTML='<option value="-1">Не выбран</option>'+options;
      el.value=fields[key]<256?fields[key]:-1;
    }
    resetPreview();
  }
  upload.onclick=()=>file.click();
  file.onchange=async()=>{
    const chosen=file.files[0]; file.value='';
    if(!chosen || busy) return;
    if(!/\.xlsx$/i.test(chosen.name) || chosen.size>5*1024*1024) return showError('Выберите файл .xlsx размером до 5 МБ.');
    generation++; lock(true); showError();
    upload.textContent='Читаю Excel…';
    try {
      if(!window.readXlsxFile) await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.onload=resolve; script.onerror=reject; script.src='/vendor/read-excel-file.js';
        document.head.appendChild(script);
      });
      const sheets=await window.readXlsxFile(chosen);
      book=sheets.filter(s=>s.data?.length);
      if(!book.length) throw Error();
      sheet.innerHTML=book.map((s,i)=>`<option value="${i}">${esc(s.sheet)}</option>`).join('');
      $('#gfFileName').textContent=chosen.name;
      selectSheet(); panel.hidden=false; upload.hidden=true;
    } catch {
      book=null; showError('Не удалось прочитать книгу. Сохраните её в формате .xlsx без пароля и проверьте, что лист заполнен.');
    } finally { upload.textContent='Загрузить Excel'; lock(false); }
  };
  sheet.onchange=selectSheet;
  for(const field of Object.values(columns)) field.onchange=resetPreview;
  start.oninput=resetPreview;
  function closeImport(){
    book=draft=previewRows=null; panel.hidden=true; upload.hidden=false; showError();
    sample.textContent=sheet.innerHTML=$('#gfFileName').textContent='';
    for(const input of Object.values(columns)) input.innerHTML='';
    tab='appointments'; draw();
  }
  $('#gfCancel').onclick=()=>{ closeImport(); load(); };
  const send=(path,method,rows)=>api(path,{method,headers:{'Content-Type':'application/json'},
    body:JSON.stringify({rows,revision:saved.revision})});
  function updateSave() {
    const valid=draft.issues.length<draft.total;
    save.hidden=!valid; preview.hidden=valid;
    save.textContent=saved.total?'Заменить список':'Сохранить список';
    hint.textContent=valid?(saved.total?'Заменит общий список обоих салонов.':'Список увидят сотрудники обоих салонов.'):'Проверьте столбцы или выберите клиента вручную.';
  }
  preview.onclick=async()=>{
    lock(true); showError();
    try {
      previewRows=rows();
      draft=await send('/api/gifts/preview','POST',previewRows);
      tab=draft.booked?'appointments':draft.waiting.length?'waiting':'issues';
      updateSave();
      draw();
    } catch(e) { showError(e.message); }
    finally { lock(false); }
  };
  save.onclick=async()=>{
    if(!draft || busy) return;
    if(saved.total && !confirm('Заменить общий список подарков для обоих салонов? Прежний список будет удалён.')) return;
    lock(true); showError();
    try {
      saved=await send('/api/gifts','PUT',previewRows);
      closeImport(); toast('Список подарков сохранён');
    } catch(e) { showError(e.message); }
    finally { lock(false); }
  };
  return load;
})();
if(location.hash==='#gifts') document.querySelector('[data-view="gifts"]').click();
