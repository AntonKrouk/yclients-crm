'use strict';
// Общая логика для браузера и проверки на тестовой книге.
const GiftColumns = (() => {
  const clean = v => String(v ?? '').trim();
  const labels = {
    phone:/^(телефон|тел\.?|моб|номер телефона|phone|mobile|сотов)/,
    name:/^(фио|ф и о|клиент|имя|полное имя|гость|name|client|фамилия и имя|фамилия имя)/,
    surname:/^(фамилия|surname|last name)$/,
    gift:/^(подар|что подар|коммент|примечание|gift|note)/
  };
  function detect(data) {
    const fields = {phone:-1,name:-1,surname:-1,gift:-1};
    for (let i=0; i<Math.min(15,data.length); i++) {
      const row = data[i].map(v=>clean(v).toLowerCase().replace(/[.]/g,'').trim());
      for (const [k,re] of Object.entries(labels)) fields[k]=row.findIndex(v=>re.test(v));
      if (fields.phone>=0 || fields.name>=0 || fields.surname>=0) return {start:i+1,fields};
    }
    const first = data.findIndex(row=>row.some(v=>clean(v)));
    const sample = data[first] || [];
    fields.phone=sample.findIndex(v=>/^\+?[\d() .-]{10,}$/.test(clean(v)));
    fields.name=sample.findIndex((v,i)=>i!==fields.phone && /\p{L}/u.test(clean(v)));
    fields.gift=-1;
    return {start:Math.max(first,0),fields};
  }
  function extract(data,start,fields) {
    const selected = Object.values(fields).filter(i=>i>=0);
    if (new Set(selected).size!==selected.length) throw Error('Каждому полю нужен отдельный столбец.');
    if (fields.phone<0 && fields.name<0 && fields.surname<0) throw Error('Выберите столбец с телефоном или ФИО.');
    if (!Number.isInteger(start) || start<0 || start>=data.length) throw Error('Проверьте номер первой строки с клиентами.');
    const rows=data.slice(start).map(row=>({
      name:[clean(row[fields.surname]),clean(row[fields.name])].filter(Boolean).join(' '),
      phone:clean(row[fields.phone]),gift:clean(row[fields.gift])
    })).filter(r=>r.phone || r.name || r.gift);
    if (!rows.length || rows.length>3000) throw Error('Выберите от 1 до 3 000 строк с клиентами.');
    return rows;
  }
  return {detect,extract};
})();
if (typeof module!=='undefined') module.exports=GiftColumns;
