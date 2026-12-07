export const units = { hq: '본부', p1: '1소대', p2: '2소대', mortar: '박격포반' };
export const categories = ['휴가', '환자', '입실', '외진', '파견', '근무취침'];
export const fresh = () => ({ total: '', groups: categories.map(name => ({ name, text: '' })) });
export const koreaDay = (date = new Date()) => new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10);
const lines = text => text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
export const headCount = text => lines(text).length;
export const absent = form => form.groups.reduce((n, g) => n + headCount(g.text), 0);

// One tab separates category and detail. One newline separates people.
export function encode(form) {
  const total = Number(form.total);
  if (!/^\d+$/.test(String(form.total)) || !Number.isSafeInteger(total) || total > 9999)
    throw Error('총원에 0부터 9,999까지의 정수를 입력하세요.');
  const names = form.groups.map(g => g.name.trim());
  if (new Set(names).size !== names.length || names.some(n => !n || /[\r\n\t]/.test(n)))
    throw Error('열외 항목의 이름을 한 줄로 입력하고 중복 항목을 확인하세요.');
  if (form.groups.some(g => /[\t\r]/.test(g.text.replaceAll('\r\n','\n'))))
    throw Error('상세내용의 탭 문자를 공백으로 바꾸세요.');
  if (categories.some((name, i) => names[i] !== name)) throw Error('기본 열외 항목을 확인하세요.');
  const rows = form.groups.flatMap((g, i) => lines(g.text).map(person => names[i] + '\t' + person));
  if (rows.length > total) throw Error('열외가 총원보다 많습니다. 인원별로 한 줄씩 입력했는지 확인하세요.');
  const entries = rows.join('\n'), extra = names.slice(categories.length).join('\n');
  if (entries.length > 50000 || extra.length > 2000) throw Error('상세내용 또는 항목 이름이 너무 깁니다.');
  return { total, entries, extra };
}

export function decode({ total, entries, extra }) {
  const map = new Map([...categories, ...lines(extra)].map(n => [n, []]));
  for (const row of lines(entries)) {
    const tab = row.indexOf('\t');
    if (tab < 1) throw Error('저장된 상세내용의 형식을 확인하세요.');
    const name = row.slice(0,tab), person = row.slice(tab + 1);
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(person);
  }
  return { total, groups: [...map].map(([name, people]) => ({ name, text: people.join('\n') })) };
}

export function aggregate(reports) {
  const combined = fresh();
  combined.total = 0;
  const indexed = new Map(combined.groups.map(g => [g.name, []]));
  for (const [id, name] of Object.entries(units)) {
    if (!reports[id]) continue;
    const item = decode(reports[id]);
    combined.total += item.total;
    for (const group of item.groups) {
      const people = lines(group.text);
      if (!people.length) continue;
      if (!indexed.has(group.name)) indexed.set(group.name, []);
      indexed.get(group.name).push(...people.map(p => name + ' ' + p));
    }
  }
  combined.groups = [...indexed].map(([name, people]) => ({ name, text: people.join('\n') }));
  return combined;
}

export function format(form, unit, day, details) {
  const missing = absent(form);
  const groups = form.groups.filter(g => headCount(g.text));
  const summary = groups.map(g => g.name.trim() + '(' + headCount(g.text) + ')').join(', ') || '없음';
  const out = ['[' + unit + '] ' + day, '1. 총원 : ' + form.total, '2. 열외 : ' + missing,
    '3. 현재원 : ' + (Number(form.total) - missing), '4. 열외내용 : ' + summary];
  if (details) for (const g of groups) out.push('', '■ ' + g.name.trim(), ...lines(g.text).map(p => '- ' + p));
  return out.join('\n');
}

export function legacyDraft(unit, storage) {
  try {
    const old = JSON.parse(storage.getItem('dtr-v3'))?.drafts?.[units[unit]];
    if (!old || !Array.isArray(old.groups)) return null;
    const form = fresh();
    form.total = old.total;
    for (const group of old.groups) {
      if (typeof group.name !== 'string' || !Array.isArray(group.people) || !group.people.every(p => typeof p === 'string')) return null;
      const existing = form.groups.find(g => g.name === group.name);
      if (existing) existing.text = group.people.join('\n');
      else form.groups.push({ name: group.name, text: group.people.join('\n') });
    }
    encode(form);
    return form;
  } catch { return null; }
}
