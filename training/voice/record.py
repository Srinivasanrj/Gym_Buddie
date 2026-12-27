"""Records the app's own sentences with Qwen3-TTS (Apache 2.0) and checks each one with Whisper.
Needs an Apple computer and: pip install "mlx-audio[tts]" lameenc
  node training/voice/lines.mjs > lines.json
  python training/voice/record.py lines.json apps/mobile/assets/voice [speaker] [name of the .ts file]
  bro: Ryan voicePack, in assets/voice. bestie: Serena voicePackBestie, in assets/voice/bestie.
Only missing sentences are recorded. Delete the .mp3 files to record everything again."""
import hashlib, json, re, sys
from pathlib import Path
import lameenc, mlx.core as mx, numpy as np
from mlx_audio.stt.utils import load_model as load_ears
from mlx_audio.tts.utils import load_model

MODEL, EARS, RATE = 'mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit', 'mlx-community/whisper-small.en-asr-fp16', 24000
SMALL = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = {20: 'twenty', 30: 'thirty', 40: 'forty', 50: 'fifty', 60: 'sixty', 70: 'seventy', 80: 'eighty', 90: 'ninety'}
def number(n): return SMALL[n] if n < 20 else TENS[n // 10 * 10] + ('' if n % 10 == 0 else '-' + SMALL[n % 10])
def spoken(t): # numbers as words, and a bare count with some life in it
    t = re.sub(r'\d+', lambda m: number(int(m[0])), t); t = t[0].upper() + t[1:]
    return t if t[-1] in '.!?' else t + '!'
def plain(t):
    t = re.sub(r'\d+', lambda m: number(int(m[0])) if int(m[0]) < 100 else m[0], t.lower().replace('’', "'"))
    return re.sub(r'[^a-z]', '', t.replace('-', ' '))
def close(a, b): # share of letters that differ
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        last, row[0] = row[0], i
        for j, y in enumerate(b, 1): last, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, last + (x != y))
    return row[-1] / max(1, len(a))
def tidy(a): # cuts silence at both ends and makes every clip equally loud
    a = np.asarray(a, dtype=np.float32).reshape(-1); n = 240
    loud = np.sqrt(np.array([np.mean(a[i:i + n] ** 2) for i in range(0, len(a) - n, n)]) + 1e-12); on = np.where(loud > loud.max() * 0.03)[0]
    a = a[max(0, on[0] * n - 480):on[-1] * n + n + 1920]
    voiced = loud[loud > loud.max() * 0.15]; a = a * (0.13 / np.sqrt(np.mean(voiced ** 2)))
    top = np.abs(a).max(); a = a * min(1, 0.95 / top); a[:120] *= np.linspace(0, 1, 120); a[-960:] *= np.linspace(1, 0, 960)
    return a
def save(a, path):
    e = lameenc.Encoder(); e.set_bit_rate(56); e.set_in_sample_rate(RATE); e.set_channels(1); e.set_quality(2); e.silence()
    path.write_bytes(bytes(e.encode((a * 32767).astype(np.int16).tobytes()) + e.flush()))

def main():
    lines, out, voice = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]), (sys.argv[3] if len(sys.argv) > 3 else 'Ryan')
    out.mkdir(parents=True, exist_ok=True); name = lambda t: hashlib.sha256(t.encode()).hexdigest()[:12]
    todo = [l for l in lines if not (out / f"{name(l['text'])}.mp3").exists()]
    if todo:
        tts, ears = load_model(MODEL), load_ears(EARS)
        for k, l in enumerate(todo):
            want, best = plain(l['text']), None
            for attempt in range(5):
                mx.random.seed(7 + attempt)
                a = tidy(np.concatenate([np.asarray(r.audio) for r in tts.generate_custom_voice(text=spoken(l['text']), speaker=voice, language='English', instruct=l['how'])]))
                heard = ears.generate(mx.array(np.interp(np.arange(0, len(a), 1.5), np.arange(len(a)), a).astype(np.float32))).text
                seconds, most = len(a) / RATE, 0.9 + len(want) * 0.12
                score = close(want, plain(heard)) + max(0, seconds - most)
                if best is None or score < best[0]: best = (score, a, heard, seconds)
                if score <= 0.08: break
            save(best[1], out / f"{name(l['text'])}.mp3")
            print(k + 1, len(todo), f'{best[0]:.2f}', f'{best[3]:.1f}s', attempt + 1, l['text'], '' if best[0] <= 0.08 else f'<< HEARD: {best[2]}', flush=True)
    app = next(p for p in out.resolve().parents if (p / 'app.json').exists() or (p / 'app.config.ts').exists() or (p / 'src/platform').exists()); at = out.resolve().relative_to(app)
    rows = [f"  {json.dumps(l['text'], ensure_ascii=False)}: require('../../{at}/{name(l['text'])}.mp3')," for l in lines]
    (app / f"src/platform/{sys.argv[4] if len(sys.argv) > 4 else 'voicePack'}.ts").write_text("/* eslint-disable @typescript-eslint/no-require-imports */\n// Written by training/voice/record.py. The app's own sentences, recorded with an open voice model, so they need no internet and no key.\nexport const PACK: Record<string, number> = {\n" + '\n'.join(rows) + '\n};\n')
if __name__ == '__main__': main()
