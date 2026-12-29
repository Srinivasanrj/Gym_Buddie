import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appFrom, byUse, FIRST_APPS, REST_LINES, socialAsked, staysInside, urgentInText, type SocialApp } from '../src/index.ts';

const mine: SocialApp[] = [...FIRST_APPS, appFrom('sharechat.com')!];
for (const [text, want] of [
  ['Can I open Instagram?', 'instagram'], ['let me check insta', 'instagram'], ['open YouTube please', 'youtube'], ['I want to scroll Facebook', 'facebook'], ['open Sharechat', 'sharechat.com'], ['open social media', 'any'], ['open Reddit', 'any'],
  ['Don’t open Instagram', null], ['close Instagram', null], ['I saw it on Instagram', null], ['my friend is on Facebook', null], ['open the camera', null], ['how do I do a squat', null],
] as const) test(`social app asked for: ${text}`, () => { const got = socialAsked(text, mine); assert.equal(got && got !== 'any' ? got.id : got, want); });

test('the user can add an app by name or address, and nothing else', () => {
  assert.equal(appFrom('Snapchat')!.url, 'https://www.snapchat.com/web'); assert.equal(appFrom('insta')!.id, 'instagram');
  assert.deepEqual([appFrom('sharechat.com')!.name, appFrom('http://sharechat.com/feed')!.url], ['Sharechat', 'https://sharechat.com/feed']);
  assert.equal(appFrom('https://www.reddit.com/r/fitness')!.id, 'reddit');
  for (const bad of ['', 'my app', 'javascript:alert(1)', 'file:///etc', 'intent://x', 'user:pw@evil.com']) assert.equal(appFrom(bad), null, bad);
});
test('the most used app comes first', () => {
  const [a, b, c] = FIRST_APPS;
  assert.deepEqual(byUse([a, { ...b, connected: true }, { ...c, uses: 3 }]).map((x) => x.id), [c.id, b.id, a.id]);
});
test('links that jump into another app are not followed, so the timer stays on top', () => {
  assert.ok(staysInside('https://www.instagram.com/') && staysInside('about:blank'));
  assert.ok(!staysInside('instagram://user') && !staysInside('intent://x#Intent;end') && !staysInside('javascript:alert(1)'));
});
test('every line is safe to say', () => { for (const line of Object.values(REST_LINES).flat()) { assert.equal(urgentInText(line), null, line); assert.doesNotMatch(line, /\b(?:lazy|weak|tired|pain|must)\b/i); } });
