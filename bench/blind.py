# Makes a blind A/B page from two sets of result folders. The key is saved separately and never put in the page.
#   python3 bench/blind.py ROUND "glob one" "glob two" task,task [set]     set "final" reads tasks-final.json
# When one side has no picture the pair is not shown. It is written in the key as won by the other side.
import sys, os, glob, json, random, base64
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'results')
rnd, one, two, ids = sys.argv[1:5]; which = f'-{sys.argv[5]}' if len(sys.argv) > 5 else ''
tasks = {t['id']: t for t in json.load(open(os.path.join(root, '..', f'tasks{which}.json')))}
def image(pattern, task):
    hits = [p for d in sorted(glob.glob(os.path.join(root, pattern))) for p in [f'{d}/{task}-{rnd}.png'] if os.path.exists(p)]
    if not hits: return None
    if len(hits) != 1: sys.exit(f'{task} round {rnd}: {len(hits)} images match {pattern}')
    return 'data:image/png;base64,' + base64.b64encode(open(hits[0], 'rb').read()).decode()
rng = random.SystemRandom()
pics_of = {t: {'one': image(one, t), 'two': image(two, t)} for t in ids.split(',')}
alone = {t: next((k for k in ('one', 'two') if p[k]), 'none') for t, p in pics_of.items() if not (p['one'] and p['two'])}
order = [t for t in pics_of if t not in alone]; rng.shuffle(order)
key, html = {}, ''
for n, t in enumerate(order, 1):
    pair = [('one', one), ('two', two)]; rng.shuffle(pair)
    key[n] = {'task': t, 'A': pair[0][0], 'B': pair[1][0]}
    wide = ' wide' if tasks[t]['width'] > 1000 else ''
    pics = ''.join(f'<figure><figcaption>{s}</figcaption><img alt="Design {s} for pair {n}" src="{pics_of[t][p[0]]}" style="width:{tasks[t]["width"]}px"></figure>' for s, p in zip('AB', pair))
    opts = ''.join(f'<label><input type="radio" name="p{n}" value="{v}"><span>{l}</span></label>' for v, l in [('A', 'A is better'), ('B', 'B is better'), ('=', 'About the same')])
    html += f'<section><h2>{n}. {t.replace("-", " ").capitalize()}</h2><p>{tasks[t]["prompt"]}</p><div class="pair{wide}">{pics}</div><fieldset><legend>Which one would you rather keep working on?</legend>{opts}</fieldset></section>'
page = '''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Blind design comparison</title><style>
*{box-sizing:border-box}body{margin:0;background:#c9ccd1;color:#17191d;font:16px/1.5 system-ui,sans-serif;padding:32px 24px 140px}
header,section{max-width:960px;margin:0 auto 24px}h1{font-size:28px;margin:0 0 8px}h2{font-size:20px;margin:0}p{margin:4px 0 16px;max-width:70ch}
section{border-top:1px solid #8d929b;padding-top:24px}.pair{display:flex;flex-wrap:wrap;gap:32px;align-items:flex-start}.wide{flex-direction:column}
figure{margin:0;max-width:100%}figcaption{font-weight:700;margin-bottom:8px}img{display:block;max-width:100%;height:auto}
fieldset{border:0;padding:0;margin:24px 0 0;display:flex;flex-wrap:wrap;gap:8px}legend{margin-bottom:8px;font-weight:600}
label span{display:block;padding:10px 16px;border-radius:8px;background:#fff;cursor:pointer}input{position:absolute;opacity:0}
input:checked+span{background:#17191d;color:#fff}input:focus-visible+span{outline:3px solid #1f5eff;outline-offset:2px}
#bar{position:fixed;inset:auto 0 0;background:#17191d;color:#fff;padding:16px 24px;display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:center}
#out{font:600 16px ui-monospace,monospace;user-select:all}button{font:600 16px system-ui;padding:10px 16px;border:0;border-radius:8px;background:#fff;color:#17191d;cursor:pointer}button:disabled{opacity:.45;cursor:default}
</style></head><body><header><h1>Which design is better?</h1><p>Same request, same model, two ways of building. The sides are shuffled for every pair. Pick on looks and layout, then copy your answers into the chat.</p></header>''' + html + '''<div id="bar"><span id="out">0 of ''' + str(len(order)) + ''' answered</span><button id="copy" disabled>Copy my answers</button></div><script>
const total=''' + str(len(order)) + ''',out=document.getElementById('out'),copy=document.getElementById('copy');
addEventListener('change',()=>{const a=[...document.querySelectorAll('input:checked')].map(i=>i.name.slice(1)+i.value);copy.textContent='Copy my answers';copy.disabled=a.length<total;out.textContent=a.length<total?a.length+' of '+total+' answered':a.join(' ')});
copy.onclick=async()=>{try{await navigator.clipboard.writeText(out.textContent);copy.textContent='Copied'}catch{getSelection().selectAllChildren(out);copy.textContent='Selected. Press Command-C'}};
</script></body></html>'''
dest = os.path.join(root, 'blind'); os.makedirs(dest, exist_ok=True)
open(f'{dest}/index.html', 'w').write(page); json.dump({'round': rnd, 'one': one, 'two': two, 'pairs': key, 'only_one_delivered': alone}, open(f'{dest}/key.json', 'w'), indent=1)
print('ready', len(order), 'pairs, not shown:', len(alone), os.path.getsize(f'{dest}/index.html') // 1024, 'KB')
