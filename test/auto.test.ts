import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// The window has no build step, so the two lines are read out of the page itself.
const page = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8'), code = page.slice(page.indexOf('const DO = '), page.indexOf('/** The task that will run')), auto = new Function(`${code}; return auto1;`)() as (t: string, talking?: boolean) => string;
test('Auto reads the task from the words', () => {
  const l: [string, string[]][] = [
    ['ask', ['wtf is going?', 'why asking all this', 'How does the total work', 'Explain the basket', 'Is this safe to use?', 'can you explain how it saves?', 'tell me what this file does', 'Why does the menu not close?', 'what if the name is empty', 'when does the discount start', 'where is the total saved', 'how come it does not save', 'why does it crash when I press Book']],
    ['change', ['Make the button blue', 'Can you make the button blue?', 'please add a phone field', 'Add an error message under the email', 'Bigger title', 'I want a dark version', 'Show a message when the date is wrong', 'Make the text shorter', 'could you add a discount for 7 days?', 'When I press Book, show a message', 'If the date is wrong, show an error']],
    ['debug', ['fix all', 'The total is wrong when I choose 7 days. It should be 346.50', "The menu doesn't close when I press Escape", 'the button does not work', 'can you fix the date?', 'Nothing happens when I press Book', 'It crashes on my phone', 'the list isnt saved', 'When I leave the name empty and press Book, nothing happens. The button is grey and no message tells me what is missing.', 'When I press Book nothing happens', 'When I choose 7 days, the total is wrong', 'where the price should be, there is an error']],
    ['refactor', ['Simplify the code', 'Split the longest file into smaller ones', 'please clean up the functions', 'Make the code simpler', 'Make it simpler', 'make the design a bit calmer']],
  ];
  for (const [want, texts] of l) for (const t of texts) assert.equal(auto(t), want, t);
});
test('after an answer it goes on talking, until a change is asked for', () => {
  assert.equal(auto('and the second one', true), 'ask'); assert.equal(auto('and the second one'), 'change'); assert.equal(auto('ok, make it blue', true), 'change'); assert.equal(auto('fix it', true), 'debug');
});
