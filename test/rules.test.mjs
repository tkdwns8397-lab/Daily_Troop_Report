import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc,getDoc,getDocs,collection,setDoc,deleteDoc,serverTimestamp } from 'firebase/firestore';
import { readFile } from 'node:fs/promises';
import { koreaDay } from '../src/report.js';
test('unit, company, identity, date and revision permissions', async () => {
  const suite=await initializeTestEnvironment({projectId:'demo-dtr-rules',firestore:{host:'127.0.0.1',port:8080,rules:await readFile('firestore.rules','utf8')}});
  try {
    await suite.clearFirestore();
    await suite.withSecurityRulesDisabled(async ctx=>{
      const db=ctx.firestore();
      for(const [id,data] of Object.entries({a:{role:'unit',unit:'p1'},b:{role:'unit',unit:'p2'},c:{role:'company'}}))
        await setDoc(doc(db,'dtrMembers',id),data);
    });
    const db=id=>id?suite.authenticatedContext(id).firestore():suite.unauthenticatedContext().firestore();
    const date=koreaDay(), ref=(db,day=date)=>doc(db,'dtrUnits','p1','reports',day);
    const [a,b,c,unknown,anon]=['a','b','c','unknown',null].map(db);
    const make=(revision,more={})=>({total:2,entries:'휴가\t예시 1\n외진\t예시 2',extra:'',revision,author:'a',updatedAt:serverTimestamp(),...more});
    await assertSucceeds(setDoc(ref(a),make(1)));
    await assertSucceeds(getDoc(ref(c)));
    await assertSucceeds(getDocs(collection(a,'dtrUnits','p1','reports')));
    for(const denied of [b,unknown,anon]) await assertFails(getDoc(ref(denied)));
    for(const denied of [b,c,unknown,anon]) await assertFails(setDoc(ref(denied),make(2)));
    await assertFails(setDoc(doc(a,'dtrMembers','a'),{role:'company'}));
    for(const bad of [make(1),make(2,{total:1}),make(2,{entries:'no separator'}),make(2,{author:'b'}),make(2,{total:-1})])
      await assertFails(setDoc(ref(a),bad));
    await assertFails(setDoc(ref(a,'2000-01-01'),make(1)));
    await assertFails(deleteDoc(ref(a)));
    await assertSucceeds(setDoc(ref(a),make(2,{entries:'',total:3})));
    assert.equal((await getDoc(ref(c))).data().revision,2);
  } finally {await suite.cleanup();}
});
