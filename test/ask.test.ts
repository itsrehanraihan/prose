import test from 'node:test';
import assert from 'node:assert/strict';
import { approved, briefOf, partsOf, planFor, questionsFor, wrongText } from '../src/ask.ts';
import { expectFrom } from '../src/request.ts';
import { wrongPlan as wrongPage } from '../src/page.ts';

const says = (...r: object[]) => { const seen: any[] = []; return { seen, ask: async (m: any) => { seen.push(m); return { text: JSON.stringify(r[Math.min(seen.length, r.length) - 1]), inputTokens: 1, outputTokens: 1, seconds: 0 }; } }; };
const q = (question: string) => ({ question, options: ['A', 'B'] }), base = { agent: 'dez', job: 'design', request: 'A section for my bakery' };
const draft = { title: 'Bakery section', name: 'Logo', visitor: 'Locals', action: 'Order bread', width: 1440, parts: [{ name: 'Intro', content: 'Bread from 7 am' }, { name: 'Loaves', content: 'Rye $6, White $4' }], samples: ['Rye $6'] };
test('asks at most four questions and never about looks', async () => {
  const s = says({ questions: [q('Which colors do you like?')] }, { questions: [1, 2, 3, 4, 5].map((n) => q(`Fact ${n}?`)) }, { questions: [q('What do you sell most?')] });
  assert.deepEqual((await questionsFor({ ...base, ask: s.ask })).map((x) => x.question), ['What do you sell most?']);
  assert.match(s.seen[1].at(-1).content, /asks about looks/); assert.match(s.seen[2].at(-1).content, /at most 4/); assert.match(s.seen[0][0].content, /You are Dez/);
});
test('names are typed, not guessed, and dashes cost no extra try', async () => {
  const s = says({ questions: [{ question: 'What is the gym called?', options: ['Iron House', 'The Forge'] }] }, { questions: [{ question: 'What is the gym called?', options: [] }, { question: 'When are you open?', options: ['8\u201311 am', 'Daily \u2014 late', "I'll type my own"] }] });
  assert.deepEqual((await questionsFor({ ...base, ask: s.ask })).map((x) => x.options), [[], ['8 to 11 am', 'Daily, late']]); assert.equal(s.seen.length, 2);
});
test('a clear request needs no questions', async () => assert.deepEqual(await questionsFor({ ...base, ask: says({ questions: [] }).ask }), []));
test('a plan keeps every fact and quoted word, and owns up to made-up figures', async () => {
  const s = says(draft, { ...draft, parts: [{ name: 'Intro', content: 'Fresh daily. Bread from 7 am' }, draft.parts[1]] });
  const t = await planFor({ ...base, request: "A section with 'Fresh daily'", questions: [q('When do you open?')], answers: ['7 am'], ask: s.ask });
  assert.match(s.seen[1].at(-1).content, /'Fresh daily' must be in a part/); assert.match(t, /Size: 1440 wide/); assert.match(t, /\* Rye \$6\n\* these figures: \$4$/); assert.deepEqual(partsOf(t), ['Intro', 'Loaves']);
  const e = expectFrom(approved(t)); assert.equal(e.width, 1440); assert.deepEqual(e.texts, ['Fresh daily']); assert.doesNotMatch(approved(t), /Made up/);
});
test('only the quotes of the person stay in a plan', async () => {
  const s = says({ ...draft, parts: [{ name: 'Tasks', content: "Cards: 'Basil, 80 ml, keep it moist' and \"Fern\", under 'Fresh daily'. The owner's plants" }], samples: ["'Basil'"] }), t = await planFor({ ...base, request: "Plants section with 'Fresh daily'", ask: s.ask });
  assert.match(t, /Cards: Basil, 80 ml, keep it moist and Fern, under 'Fresh daily'\. The owner's plants/); assert.deepEqual(expectFrom(approved(t)).texts, ['Fresh daily']);
});
test('a fact that is left out is asked for again', async () => {
  const s = says(draft, { ...draft, parts: [...draft.parts, { name: 'Offer', content: 'Cake for £12' }] }); await planFor({ ...base, request: 'Bakery section, cake costs £12', ask: s.ask }); assert.match(s.seen[1].at(-1).content, /£12, and the plan leaves it out/);
});
test('changing a draft sends it along, and facts may then go', async () => {
  const s = says(draft); await planFor({ ...base, request: 'Bakery section, cake costs £12', before: 'OLD PLAN', note: 'No cake please', ask: s.ask }); assert.equal(s.seen.length, 1); assert.match(s.seen[0][1].content, /OLD PLAN[\s\S]*No cake please/);
});
test('an edited plan must still have parts, and a page keeps the approved ones', () => {
  assert.match(wrongText('just words', false)!, /numbered part/); const t = 'X\n\nParts, in order:\n1. Hero: a\n2. Rooms: b\n\nMade up, change what is wrong:\n* 3. nothing: x'; assert.deepEqual(partsOf(t), ['Hero', 'Rooms']); assert.match(wrongText(t, true)!, /3 to 8/);
  assert.match(wrongPage({ name: 'a', visitor: 'b', action: 'c', setPiece: 'd', menu: ['1', '2', '3'], sections: [{ name: 'Hero', move: 'x', question: 'x', plate: 'light', content: 'x' }] }, ['Hero', 'Rooms'])[0], /approved exactly these sections in this order: Hero, Rooms/);
  assert.throws(() => briefOf('../src')); assert.deepEqual(partsOf('Home page for a bakery'), []);
});
test('a name typed only in the name line is asked for in the design', () => {
  const plan = (name: string, part: string) => `Booking\n\nName: ${name}\nSize: 1440 wide\n\nParts, in order:\n1. Hero: ${part}`;
  assert.match(approved(plan('Kiln Room', 'Learn pottery')), /Show the name "Kiln Room" once/); assert.doesNotMatch(approved(plan('Kiln Room', 'Learn at Kiln Room')), /Show the name/); assert.doesNotMatch(approved(plan('Logo', 'x')), /Show the name/);
});
test('a plan for a program holds behaviours, not a page', async () => {
  const seen: string[] = [], d = { title: 'Opening hours', parts: [{ name: 'Open now', content: 'Gives yes from 12:00 to 22:00' }], samples: ['The closing time counts as closed'] };
  const t = await planFor({ agent: 'cod', job: 'program', request: 'Say if we are open', ask: (async (m: any) => { seen.push(m[1].content); return { text: JSON.stringify(d), seconds: 0, inputTokens: 0, outputTokens: 0 }; }) as never });
  assert.match(seen[0], /one behaviour/); assert.doesNotMatch(seen[0], /visitor|width/); assert.equal(t, 'Opening hours\n\nParts, in order:\n1. Open now: Gives yes from 12:00 to 22:00\n\nMade up, change what is wrong:\n* The closing time counts as closed'); assert.match(approved(t, true), /^Build this approved plan/);
});

test('a range of days or months keeps its meaning without a long dash', async () => {
  const { plainDashes } = await import('../src/ask.ts');
  for (const [a, b] of [['Mon–Fri 9–5, Sat 10–4', 'Mon to Fri 9 to 5, Sat 10 to 4'], ['Tuesday – Friday', 'Tuesday to Friday'], ['open Apr—Oct', 'open Apr to Oct'], ['Repairs — done well', 'Repairs, done well'], ['Sun–drenched rooms', 'Sun, drenched rooms'], ['Common–Friday', 'Common, Friday']]) assert.equal(plainDashes(a), b);
});
