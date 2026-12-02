"""Bundle Grim Oak into one self-contained HTML file (scripts, art and audio inlined)."""
import base64, json, os, re
W = 'web'
html = open(f'{W}/index.html').read()
aud = {os.path.splitext(f)[0]: base64.b64encode(open(f'build/aud/{f}', 'rb').read()).decode() for f in sorted(os.listdir('build/aud'))}
atlas = 'data:image/png;base64,' + base64.b64encode(open(f'{W}/art/atlas.png', 'rb').read()).decode()

audio_js = open(f'{W}/js/audio.js').read()
audio_js = audio_js.replace("""      Promise.all(SFX.map(n => fetch('audio/sfx_' + n + '.mp3').then(r => r.arrayBuffer())""",
                            """      Promise.all(SFX.map(n => Promise.resolve(window.GO_AUDIO_BUF('sfx_' + n))""")
audio_js = audio_js.replace("""      el.src = 'audio/' + file + '.mp3';""", """      el.src = window.GO_AUDIO_URL(file);""")
assert 'GO_AUDIO_BUF' in audio_js and 'GO_AUDIO_URL' in audio_js
main_js = open(f'{W}/js/main.js').read().replace("atlasImg.src = 'art/atlas.png';", "atlasImg.src = window.GO_ATLAS_IMG;")
assert 'GO_ATLAS_IMG' in main_js

helper = """(function(){var A=window.GO_AUDIO_B64,cache={};
function bytes(n){var s=atob(A[n]||''),u=new Uint8Array(s.length);for(var i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u;}
window.GO_AUDIO_BUF=function(n){return bytes(n).buffer;};
window.GO_AUDIO_URL=function(n){if(!cache[n])cache[n]=URL.createObjectURL(new Blob([bytes(n)],{type:'audio/mpeg'}));return cache[n];};})();"""

files = {
    'levels.js': open(f'{W}/levels.js').read(), 'art/atlas.js': open(f'{W}/art/atlas.js').read(),
    'js/core.js': open(f'{W}/js/core.js').read(), 'js/render.js': open(f'{W}/js/render.js').read(),
    'js/audio.js': audio_js, 'js/minigames.js': open(f'{W}/js/minigames.js').read(), 'js/main.js': main_js,
}
def inline(m):
    src = m.group(1)
    code = files[src].replace('</script', '<\\/script')
    pre = ''
    if src == 'levels.js':
        pre = ('<script>window.GO_ATLAS_IMG=' + json.dumps(atlas) + ';window.GO_AUDIO_B64=' + json.dumps(aud) + ';</script>\n<script>' + helper + '</script>\n')
    return pre + '<script>\n' + code + '\n</script>'
out = re.sub(r'<script src="([^"]+)"></script>', inline, html)
assert '<script src=' not in out
os.makedirs('build', exist_ok=True)
open('build/index.html', 'w').write(out)
print('bundle', round(len(out) / 1e6, 2), 'MB')
