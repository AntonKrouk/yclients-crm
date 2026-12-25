'use strict';

const loadGifts = (() => {
  const columns = {phone:$('#gfPhone'), name:$('#gfName'), surname:$('#gfSurname'), gift:$('#gfGift')};
  const upload=$('#gfUpload'), file=$('#gfFile'), panel=$('#gfImport'), body=$('#gfBody');
  const sheet=$('#gfSheet'), start=$('#gfStart'), save=$('#gfSave'), preview=$('#gfPreview');
  const hint=$('#gfHint'), error=$('#gfError'), sample=$('#gfSample');
  const picker=$('#gfPicker'), search=$('#gfSearch'), options=$('#gfOptions');
  const filter=$('#gfFilter'), add=$('#gfAdd'), addSearch=$('#gfAddSearch'), addResults=$('#gfAddResults');
  const bar=$('#gfListBar'), select=$('#gfList'), archive=$('#gfArchive'), archived=$('#gfArchived');
  const dialog=$('#gfListDialog'), listName=$('#gfListName'), listError=$('#gfListError');
  const selected=()=>saved?.lists.find(list=>list.id===saved.listId);
  const reference=()=>({listId:saved.listId,revision:saved.revision});
  const isArchived=()=>Boolean(selected()?.archivedAt);
  let creating=false;
  let picking=null;
  let saved=null, book=null, draft=null, previewRows=null, tab='appointments', generation=0, busy=false;
  const dateLabel = day => new Date(day+'T12:00:00+03:00').toLocaleDateString('ru-RU',{
    weekday:'long',day:'numeric',month:'long', timeZone:'Europe/Moscow'
  });
  const stamp = date => new Date(date).toLocaleString('ru-RU',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'});
  function showError(text='') { error.textContent=text; error.hidden=!text; }
  function lock(value) {
    busy=value;
    upload.disabled=value || !selected() || isArchived();
    addSearch.disabled=value;
    for (const el of document.querySelectorAll('#gfListBar button,#gfList,#gfRestore')) el.disabled=value || !!book;
    for (const el of dialog.querySelectorAll('button,input')) el.disabled=value;
    for(const input of panel.querySelectorAll('button,select,input')) input.disabled=value;
  }
  function drawLists() {
    const current=selected(), inArchive=isArchived();
    const group=saved.lists.filter(l=>Boolean(l.archivedAt)===inArchive);
    const other=saved.lists.filter(l=>Boolean(l.archivedAt)!==inArchive);
    bar.hidden=false;
    select.hidden=$('#gfManage').hidden=!current;
    const html=group.map(l=>`<option value="${l.id}">${esc(l.name)}</option>`).join('');
    if (select.innerHTML!==html) select.innerHTML=html;
    select.value=current?.id || '';
    archive.hidden=!other.length;
    archive.textContent=`${inArchive?'К активным':'Архив'} · ${other.length}`;
    archive.onclick=()=>load(other[0].id);
    $('#gfExcel').hidden=!current || inArchive;
    archived.hidden=!inArchive;
    if (inArchive) archived.querySelector('span').textContent=`Архив · ${stamp(current.archivedAt)}. Выдачи и расписание сохранены на эту дату.`;
  }
  function initialTab(data) {
    if (isArchived() && data.given.length) return 'given';
    if (data.booked) return 'appointments';
    if (data.waiting.length) return 'waiting';
    return data.issues.length ? 'issues' : 'given';
  }
  function display(data) {
    const changed=saved?.listId!==data.listId || isArchived()!==Boolean(data.lists.find(l=>l.id===data.listId)?.archivedAt);
    saved=data;
    if (changed) {
      resetAdd();
      filter.value='';
      tab=initialTab(data);
      try { sessionStorage.setItem('giftListId',String(data.listId || '')); } catch {}
    }
    draw();
  }
  function editList(create) {
    if (busy || book) return;
    generation++;
    creating=create;
    $('#gfListTitle').textContent=create?'Новый список':'Управление списком';
    $('#gfListSave').textContent=create?'Создать':'Сохранить название';
    $('#gfListTools').hidden=create;
    $('#gfMove').hidden=isArchived();
    listName.value=create?'':selected().name;
    listError.hidden=true;
    dialog.showModal();
    listName.select();
  }
  async function manage(method,fields,message) {
    if (busy || book) return;
    generation++; lock(true); showError();
    try {
      const data=await api('/api/gifts/lists',{method,headers:{'Content-Type':'application/json'},
        body:JSON.stringify(method==='POST'?fields:{...reference(),...fields})});
      dialog.close();
      display(data);
      toast(message);
    } catch (e) {
      if (e.status===409 || e.status===404) {
        dialog.close(); lock(false); await load();
      }
      if (dialog.open) { listError.hidden=false; listError.textContent=e.message; }
      else showError(e.message);
    } finally { lock(false); }
  }
  select.onchange=()=>load(Number(select.value));
  $('#gfNew').onclick=()=>editList(true);
  $('#gfManage').onclick=()=>editList(false);
  $('#gfListCancel').onclick=()=>dialog.close();
  $('#gfListForm').onsubmit=e=>{
    e.preventDefault();
    manage(creating?'POST':'PUT',{name:listName.value},creating?'Список создан':'Название сохранено');
  };
  $('#gfMove').onclick=()=>{
    if (confirm(`Перенести «${selected().name}» в архив? Список и отметки сохранятся. Для изменений его можно будет восстановить.`))
      manage('PUT',{archived:true},'Список перенесён в архив');
  };
  $('#gfRestore').onclick=()=>manage('PUT',{archived:false},'Список восстановлен. Расписание обновлено');
  $('#gfDelete').onclick=()=>{
    if (confirm(`Удалить список «${selected().name}» для обоих салонов навсегда? Все его отметки о выдаче будут потеряны. Остальные списки и карточки клиентов сохранятся.`))
      manage('DELETE',{},'Список удалён');
  };
  function row(r) {
    const method={manual:'выбран вручную',cleaned:'ФИО без пометок',exact:'по ФИО'}[r.method];
    const readOnly=isArchived() || !!book;
    const canChoose=!isArchived() && (!book || draft) && r.reason && r.name && !r.phone;
    const name=esc(r.name || r.phone || 'Нет данных');
    const who=r.id ? `<button class="gf-person" data-client="${r.id}">${name}</button>` : `<b>${name}</b>`;
    const given=Boolean(r.givenAt);
    const label=readOnly?(given?'Подарили':'Не подарили'):given?'Отменить выдачу подарка':'Отметить выдачу подарка';
    return `<div class="gf-row${r.times?'':' gf-other'}${given?' gf-given':''}">
      ${r.times?`<div class="gf-time">${r.times[0]}${r.times.length>1?`<small>и ${r.times.slice(1).join(', ')}</small>`:''}</div>`:''}
      <div class="gf-who">${who}<small>${esc(r.phone || '')}${method?' · '+method:''}</small>
      ${r.sourceName && r.sourceName!==r.name?`<small>В Excel · ${esc(r.sourceName)}</small>`:''}</div>
      <div>${r.times?`<span class="gf-branch">${esc(r.branch || 'Салон не указан')}</span>`:''}
        ${r.reason?`<span class="gf-reason">${esc(r.reason)}</span>`:''}
        ${canChoose?`<button class="btn gf-choose" data-pick="${r.index}">Выбрать клиента</button>`:''}
        ${!isArchived() && (!book || draft) && r.manual?.length ? r.manual.map(m=>`<button class="btn gf-choose" data-undo="${m.index}">Отменить выбор · ${esc(m.name)}</button>`).join(''):''}
        ${r.times && r.visits>1?`<small>Повторный визит</small>`:''}
        ${r.attended?'<small>Клиент был в салоне</small>':''}
        ${tab==='given'?`<small>Подарили · ${stamp(r.givenAt)}</small>`:''}</div>
      <div class="gf-note">${esc(r.gifts?.join(' · ') || r.gift || '')}</div>
      <div class="gf-controls">
        <button type="button" class="gf-give" data-give="${r.index}" aria-pressed="${given}" title="${label}" aria-label="${label} · ${name}" ${readOnly?'disabled':''}>
          <span aria-hidden="true">${given?'✓':''}</span>Подарили</button>
        ${readOnly?'':`<button type="button" class="gf-remove" data-remove="${r.index}" title="Удалить из списка" aria-label="Удалить из списка · ${name}">
          <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>
        </button>`}
      </div>
    </div>`;
  }
  const fold=text=>text.toLowerCase().replace(/ё/g,'е');
  function matches(query) {
    if (!query) return ()=>true;
    if (/^[+\d\s().-]+$/.test(query)) {
      const digits=query.replace(/\D/g,'').slice(-10);
      return r=>!!digits && (r.phone || '').replace(/\D/g,'').includes(digits);
    }
    const words=fold(query).split(/\s+/);
    return r=>{
      const text=fold([r.name,...(r.sourceNames || [])].join(' '));
      return words.every(w=>text.includes(w));
    };
  }
  filter.oninput=()=>draw(true);
  const uploadLabel=()=>saved?.total?'Обновить из Excel':'Загрузить Excel';
  function draw(searching=false) {
    const d=draft || saved;
    if (!d) return;
    drawLists();
    upload.textContent=uploadLabel();
    add.hidden=!selected() || isArchived() || !!book;
    if (add.hidden) resetAdd();
    filter.hidden=!d.total;
    if (!d.total) filter.value='';
    $('#gfSubtitle').textContent=draft?'Предпросмотр · список ещё не сохранён':
      d.savedAt?`Список от ${stamp(d.savedAt)} · время по Москве`:'Ближайшие визиты по дням и салонам';
    if (!d.total) {
      if (!selected() || isArchived()) {
        body.innerHTML=isArchived()?'<div class="card gf-empty">В архивном списке нет клиентов.</div>':
          '<div class="card gf-empty"><h2>Создайте первый список</h2><p>Нажмите «+ Новый список», укажите название и добавьте клиентов из CRM или загрузите Excel.</p></div>';
        return;
      }
      body.innerHTML=`<div class="card gf-empty"><h2>Кому подготовить подарок?</h2>
      <p>Добавьте клиентов по имени или телефону из CRM или загрузите список из Excel. В разделе «Проверить» можно уточнить совпадения из файла.</p>
      <p>CRM покажет дату, время и салон каждого визита. После синхронизации с YCLIENTS переносы и отмены учтутся автоматически.</p></div>`;
      return;
    }
    const query=filter.value.trim(), match=matches(query);
    const appointments=d.appointments.filter(r=>(!currentBranch || r.branch===currentBranch) && match(r));
    const lists={waiting:d.waiting.filter(match),issues:d.issues.filter(match),given:d.given.filter(match)};
    const tabs=[['appointments','С записью',new Set(appointments.map(r=>r.id)).size],
      ['waiting','Без записи',lists.waiting.length],['issues','Проверить',lists.issues.length],
      ['given','Подарили',lists.given.length]];
    if (searching && query && !tabs.some(([key,,n])=>key===tab && n)) {
      tab=tabs.find(([,,n])=>n)?.[0] || tab;
    }
    let html=`<div class="gf-tabs">${tabs.map(([key,title,n])=>`<button type="button" data-gf-tab="${key}" aria-pressed="${tab===key}">${title} <b>${n}</b></button>`).join('')}</div>
      <div class="gf-info">Сопоставлено строк · ${d.total-d.issues.length} из ${d.total}
      ${d.stats?.exact?' &nbsp; По ФИО · '+d.stats.exact:''}
      ${d.stats?.cleaned?' &nbsp; После очистки · '+d.stats.cleaned:''}
      ${d.stats?.manual?' &nbsp; Вручную · '+d.stats.manual:''}${d.duplicates?' &nbsp; Одинаковые клиенты объединены · '+d.duplicates:''}
      ${currentBranch?' &nbsp; '+(tab==='appointments'?'Визиты · '+esc(currentBranch):'Все филиалы'):''}</div>`;
    if (query && !tabs.some(([key,,n])=>key===tab && n)) {
      html+='<div class="empty">В этом разделе совпадений нет.</div>';
    } else if (tab==='appointments') {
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
      if (!days.size) html+='<div class="empty">В выбранных филиалах нет визитов, к которым нужно подготовить подарок.</div>';
    } else {
      const list=lists[tab];
      if (list.length) html+=`<div class="card gf-list">${list.map(row).join('')}</div>`;
      else html+=`<div class="empty">${tab==='given'?'Пока нет отметок о выдаче подарков.':tab==='issues'?'Все строки сопоставлены.':'Нет клиентов без записи, ожидающих подарок.'}</div>`;
    }
    if (body.innerHTML!==html) {
      const focused=document.activeElement?.dataset.gfTab;
      body.innerHTML=html;
      if(focused) body.querySelector('[data-gf-tab="'+focused+'"]')?.focus({preventScroll:true});
    }
  }
  function clientSearch(field,results,selectCard,initial) {
    let timer, requestId=0, cards=[];
    const adding=field===addSearch;
    function render(list) {
      cards=list;
      const members=new Map();
      if (adding) {
        for (const person of [...saved.appointments,...saved.waiting,...saved.given]) {
          members.set(person.key || person.givenKey,person.givenAt?'Подарили':'В списке');
        }
      }
      results.innerHTML=list.map((c,i)=>{
        const state=members.get(c.key);
        return `<button class="btn" type="button" data-option="${i}" ${state?'disabled':''}>
          <span><b>${esc(c.name || 'Без имени')}</b>
          <small>${esc(c.phone || 'Нет телефона')} · ${esc(c.branches?.join(', ') || c.branch || 'Филиал не указан')} · № ${c.id}</small></span>
          ${adding?`<span class="gf-action">${state || '+ Добавить'}</span>`:''}
        </button>`;
      }).join('') || (field.value.trim() ? 'Клиенты не найдены' : 'Введите фамилию или телефон для поиска.');
    }
    function reset() {
      clearTimeout(timer);
      requestId++;
      cards=[];
      field.value=results.textContent='';
      results.hidden=adding;
    }
    field.oninput=()=>{
      clearTimeout(timer);
      const text=field.value.trim(), id=++requestId;
      const q=/^[+\d\s().-]+$/.test(text)?text.replace(/\D/g,'').slice(-10):text;
      if (!q) return adding ? reset() : render(initial());
      cards=[];
      results.hidden=false;
      if(q.length<2) { results.textContent='Введите хотя бы два символа.'; return; }
      results.textContent='Ищу…';
      timer=setTimeout(async()=>{
        try {
          const list=await api('/api/client-search?q='+encodeURIComponent(q));
          if(id===requestId) render(list);
        } catch(e) { if(id===requestId) results.textContent=e.message; }
      },250);
    };
    results.onclick=e=>{
      const button=e.target.closest('[data-option]');
      const card=button && cards[Number(button.dataset.option)];
      if(card && !button.disabled && !busy) selectCard(card);
    };
    return reset;
  }
  const resetAdd=clientSearch(addSearch,addResults,addRecipient);
  function closeResults(e) {
    if (!addResults.hidden && !add.contains(e.target)) resetAdd();
  }
  document.addEventListener('pointerdown',closeResults);
  document.addEventListener('focusin',closeResults);
  add.onkeydown=e=>{
    if (e.key==='Escape') {
      resetAdd();
      addSearch.focus();
    }
  };
  async function addRecipient(card) {
    if (book || isArchived() || !selected()) return;
    generation++; lock(true); showError();
    resetAdd();
    try {
      saved=await api('/api/gifts/recipient',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...reference(),id:card.id,phone:card.phone || ''})});
      const booked=saved.appointments.filter(r=>r.key===card.key);
      const elsewhere=booked.length && currentBranch && !booked.some(r=>r.branch===currentBranch);
      tab=booked.length?'appointments':'waiting';
      filter.value='';
      draw();
      toast(`В списке · ${card.name || card.phone || 'Без имени'}${elsewhere?' · запись в другом филиале':''}`);
    } catch(e) {
      if ([404,409].includes(e.status)) { lock(false); await load(); }
      showError(e.message);
    } finally { lock(false); }
  }
  const candidates=()=>picking?.candidates || [];
  const resetPicker=clientSearch(search,options,card=>{
    const index=picking.index;
    picker.close();
    applyChoice(index,{id:card.id,phone:card.phone || ''});
  },candidates);
  function choose(index) {
    picking=(draft || saved).issues.find(item=>item.index===index);
    if(!picking) return;
    generation++;
    $('#gfPickerName').textContent=picking.name;
    $('#gfPickerHint').textContent='Сверьте телефон и нажмите на нужную карточку. '+
      (draft?'Выбор останется в предпросмотре до сохранения списка.':'Выбор сразу сохранится для обоих салонов.');
    resetPicker();
    search.oninput();
    picker.showModal();
  }
  $('#gfPickerClose').onclick=()=>picker.close();
  picker.onclose=()=>{resetPicker(); picking=null;};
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
          body:JSON.stringify({...reference(),index,choice})});
      }
      const result=draft || saved;
      if(!choice) tab='issues';
      else if(!result.issues.length) tab=initialTab(result);
      draw();
      if(choice && result.issues.some(r=>r.index===index)) showError('Карточка изменилась. Выберите клиента заново.');
      else toast((choice?'Клиент выбран':'Выбор отменён')+(draft?' в предпросмотре':''));
    } catch(e) {
      showError(e.message);
      if(!draft && [404,409].includes(e.status)) { lock(false); await load(); }
    } finally { lock(false); }
  }
  async function changeRecipient(index,remove) {
    if (busy || book) return;
    const person=saved[tab].find(r=>r.index===index);
    if (!person) return;
    if (remove && !confirm(`Удалить «${person.name || person.phone || 'Нет данных'}» из списка «${selected().name}» обоих салонов?${person.givenAt?' Отметка о выдаче тоже удалится.':''} Карточка клиента и записи останутся в CRM.`)) return;
    const given=!person.givenAt;
    generation++; lock(true); showError();
    try {
      saved=await api('/api/gifts/'+(remove?'recipient':'given'),{
        method:remove?'DELETE':'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...reference(),index,id:person.id ?? null,given})
      });
      if (!remove && !saved[tab].length) tab=given?'given':initialTab(saved);
      draw(!remove);
      toast(remove?'Удалено из списка подарков':given?'Подарок выдан · клиент в разделе «Подарили»':'Отметка о выдаче снята');
    } catch(e) {
      showError(e.message);
      if([404,409].includes(e.status)) { lock(false); await load(); }
    } finally { lock(false); }
  }
  body.onclick=e=>{
    const button=e.target.closest('button');
    if(!button || busy) return;
    if(button.dataset.give!==undefined) return changeRecipient(Number(button.dataset.give),false);
    if(button.dataset.remove!==undefined) return changeRecipient(Number(button.dataset.remove),true);
    if(button.dataset.pick!==undefined) choose(Number(button.dataset.pick));
    if(button.dataset.undo!==undefined) applyChoice(Number(button.dataset.undo),null);
    if(button?.dataset.client) openClient(Number(button.dataset.client));
    if(button?.dataset.gfTab) { tab=button.dataset.gfTab; draw(); }
  };
  async function load(target) {
    if (busy || picker.open || dialog.open) return;
    if (book) { draw(); return; }
    const id=++generation;
    let listId=target || saved?.listId;
    if (!saved && !listId) {
      try { listId=Number(sessionStorage.getItem('giftListId')); } catch {}
    }
    if (target) { lock(true); showError(); }
    try {
      let data;
      try { data=await api('/api/gifts'+(listId?'?listId='+listId:'')); }
      catch(e) {
        if (e.status!==404 || !listId) throw e;
        data=await api('/api/gifts');
        if (id===generation) toast('Список удалён. Списки обновлены.');
      }
      if(id!==generation) return;
      display(data); lock(false);
      if(error.dataset.loading) { showError(); delete error.dataset.loading; }
    } catch (e) {
      if(id===generation) {
        if (saved) drawLists();
        lock(false);
        showError('Не удалось обновить расписание. '+e.message); error.dataset.loading='1';
      }
    }
  }
  const data = () => book[Number(sheet.value)].data;
  function rows() {
    const fields=Object.fromEntries(Object.entries(columns).map(([k,el])=>[k,Number(el.value)]));
    return GiftColumns.extract(data(),Number(start.value)-1,fields);
  }
  function resetPreview() {
    draft=previewRows=null; save.hidden=true; preview.hidden=false; showError();
    hint.textContent=`Файл обновит только список «${selected().name}» для обоих салонов.`;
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
      filter.value=''; selectSheet(); panel.hidden=false; upload.hidden=true;
    } catch {
      book=null; showError('Не удалось прочитать книгу. Сохраните её в формате .xlsx без пароля и проверьте, что лист заполнен.');
    } finally { upload.textContent=uploadLabel(); lock(false); }
  };
  sheet.onchange=selectSheet;
  for(const field of Object.values(columns)) field.onchange=resetPreview;
  start.oninput=resetPreview;
  function closeImport(){
    book=draft=previewRows=null; panel.hidden=true; upload.hidden=false; lock(busy); showError();
    sample.textContent=sheet.innerHTML=$('#gfFileName').textContent='';
    for(const input of Object.values(columns)) input.innerHTML='';
    filter.value='';
    tab=initialTab(saved); draw();
  }
  $('#gfCancel').onclick=()=>{ closeImport(); load(); };
  const send=(path,method,rows)=>api(path,{method,headers:{'Content-Type':'application/json'},
    body:JSON.stringify({rows,...reference(),expectedGiven:method==='PUT'?draft.given.length:undefined})});
  function replacementNotice() {
    const lost=saved.given.length-draft.given.length;
    return `Клиенты, которых нет в новом файле, исчезнут из списка «${selected().name}» обоих салонов. Сохранятся отметки «Подарили» · ${draft.given.length} из ${saved.given.length}.`+
      (lost>0?` Отметки, которые не перенесутся · ${lost}.`:'');
  }
  function updateSave() {
    const valid=draft.issues.length<draft.total;
    save.hidden=!valid; preview.hidden=valid;
    save.textContent=saved.total?'Заменить список':'Сохранить список';
    hint.textContent=valid?(saved.total?replacementNotice():`Список «${selected().name}» увидят сотрудники обоих салонов.`):'Проверьте столбцы или выберите клиента вручную.';
  }
  preview.onclick=async()=>{
    lock(true); showError();
    try {
      previewRows=rows();
      draft=await send('/api/gifts/preview','POST',previewRows);
      tab=initialTab(draft);
      updateSave();
      draw();
    } catch(e) { showError(e.message); }
    finally { lock(false); }
  };
  save.onclick=async()=>{
    if(!draft || busy) return;
    if(saved.total && !confirm('Обновить список подарков? '+replacementNotice())) return;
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
