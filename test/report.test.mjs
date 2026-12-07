import test from 'node:test';
import assert from 'node:assert/strict';
import { fresh, encode, decode, aggregate, format, legacyDraft, koreaDay } from '../src/report.js';
test('Korea midnight and previous UTC day', () => {
  assert.equal(koreaDay(new Date('2026-12-06T15:00:00Z')), '2026-12-07');
});
test('fixed and custom rows round-trip and preserve the Korean report format', () => {
  const form=fresh();form.total=20;form.groups[0].text='예시 A\n\n예시 B';form.groups.push({name:'교육',text:'예시 C'});
  const data=encode(form), copy=decode(data);
  assert.deepEqual(encode(copy),data);
  const company=aggregate({hq:data,p1:data});
  assert.match(format(company,'중대','2026-12-07',false),/3. 현재원 : 34\n4. 열외내용 : 휴가\(4\), 교육\(2\)$/);
  assert.match(format(company,'중대','2026-12-07',true),/- 1소대 예시 A/);
  assert.doesNotMatch(format(copy,'본부','2026-12-07',true),/DTR3:|revision/);
});
test('zero counts and invalid or inconsistent totals', () => {
  const form=fresh();for(const n of ['',-1,1.2,10000]){form.total=n;assert.throws(()=>encode(form));}
  form.total=0;assert.equal(encode(form).entries,'');form.groups[1].text='예시';assert.throws(()=>encode(form));
});
test('imports only the selected old device draft', () => {
  const old={drafts:{'1소대':{total:2,groups:[{name:'휴가',people:['예시']}]}}};
  const data=legacyDraft('p1',{getItem:()=>JSON.stringify(old)});
  assert.equal(encode(data).entries,'휴가\t예시');assert.equal(legacyDraft('hq',{getItem:()=>JSON.stringify(old)}),null);
});
