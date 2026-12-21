'use strict';

// В карточках YCLIENTS после ФИО часто дописывают условия обслуживания.
// Отсекаем только знакомые пометки. Нельзя брать первые два слова любого
// текста или искать ФИО внутри комментария («Анна, помощница Ирины …»).
const prefix = /^[-−–]?\s*\d{1,3}\s*%\s*(?:на\s+все\s+)?/u;
const notes = [
  /^\d{1,3}\s*%/u,
  /^\d+(?:[.,]\d+)?\s*(?:ч|час|часа|часов|мин)(?!\p{L})/u,
  /^(?:в\s+)?(?:телеграмм?|telegram|тг|tg|whatsapp|ватсап|вотсап|wa|мах|макс|max|смс|sms)(?!\p{L})/u,
  /^(?:деп(?:озит)?|по\s+предоплате|предоплата|скидка|vip|вип)(?!\p{L})/u,
  /^(?:писать|звонить|не\s+(?:звонить|писать|беспокоить|записывать)|записывает|(?:делаем\s+)?запись\s+на|оставлять|напоминать)(?!\p{L})/u,
  /^к\s+\p{L}+(?:\s+\p{L}\.?)?\s+(?:не\s+записывать|по\s+предоплате)(?!\p{L})/u,
  /^(?:только\s+к|к\s+косм|укладка|маникюр|педикюр|ман\s+только|сразу\s+после|всегда\s+лучше|мытн|lumiere)(?!\p{L})/u,
];
const word = /^\p{L}+(?:[-'’]\p{L}+)*/u;
const fold = name => String(name || '').toLowerCase().replace(/ё/g,'е').trim();
const key = parts => [...parts].sort().join(' ');

function parseName(name) {
  const raw = fold(name);
  let rest = raw.replace(prefix,'').trim();
  const parts = [];
  while (rest) {
    rest = rest.replace(/^[\s,.:;!$*#"«»(){}[\]–—−-]+/u,'');
    if (!rest || (parts.length && notes.some(re=>re.test(rest)))) break;
    const token = rest.match(word)?.[0];
    if (!token || token === 'и' || token.length < 2) return null;
    parts.push(token);
    rest = rest.slice(token.length);
  }
  if (parts.length < 2) return null;
  return {key:key(parts), raw:key(raw.split(/\s+/)), parts};
}

function nameIndex(cards) {
  const index = new Map();
  for (const card of cards) {
    const parsed = parseName(card.name);
    if (!parsed) continue;
    const {parts,raw} = parsed;
    // Укороченное ФИО — только кандидат для ручной проверки, в том числе
    // когда другая карточка полностью совпадает с запросом.
    const variants = new Set([parsed.key]);
    if (parts.length > 2) {
      variants.add(key(parts.slice(0,2)));
      if (parts.length===3 && /(?:вна|вич|ична|оглы|кызы)$/u.test(parts[1])) variants.add(key([parts[0],parts[2]]));
      if (parts.length===3 && /(?:вна|вич|ична|оглы|кызы)$/u.test(parts[0])) variants.add(key(parts.slice(1)));
    }
    for (const variant of variants) {
      if (!index.has(variant)) index.set(variant,new Map());
      const people = index.get(variant);
      if (!people.has(card.key)) people.set(card.key,{card,originals:new Set()});
      const person = people.get(card.key);
      if (variant === parsed.key) {
        if (!person.originals.size) person.card = card;
        person.originals.add(raw);
      }
    }
  }
  return name => {
    const parsed = parseName(name);
    if (!parsed) return {reason:'Нужны телефон или полное имя'};
    const people = index.get(parsed.key);
    if (!people) return {reason:'ФИО не найдено'};
    const only = people.values().next().value;
    if (people.size === 1 && only.originals.size) {
      return {client:only.card,method:only.originals.has(parsed.raw)?'exact':'cleaned'};
    }
    const candidates = Array.from(people.values()).slice(0,20).map(({card}) => ({
      id:card.id,name:card.name,phone:card.phone,branch:card.branch
    }));
    return {reason:people.size>1?'Несколько клиентов с таким ФИО':'Уточните полное ФИО',candidates};
  };
}

module.exports = { nameIndex };
