import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';

// Turns down whatever this computer plays while the buddy talks. A web page may not do that, but this server runs on the same computer.
// down: gives back true when the music comes from the page's own browser. Then the browser is quiet as a whole, so the voice is played from here with say.
export type Mixer = { down(port: number, inside: boolean): Promise<boolean>; up(): Promise<void>; say(wav: Uint8Array): Promise<void>; hush(): Promise<void>; close(): void };

// Windows ends a program's helpers together with it, and the music would stay low. This small step in between lets the helper finish first.
const BETWEEN = "require('node:child_process').spawn('powershell.exe', process.argv.slice(1), { stdio: 'inherit', windowsHide: true }).on('exit', (code) => process.exit(code ?? 1))";

export function windowsMixer(notes = join(tmpdir(), 'gym-buddie-volume.txt')): Mixer {
  const helper = spawn(process.execPath, ['-e', BETWEEN, '--', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'mixer.ps1'), '-Notes', notes], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, detached: true });
  const waiting: { done: (line: string) => void; fail: (e: Error) => void }[] = [];
  let ready = false, over = false;
  const stop = (why: string) => { if (!over && why) console.error(`Quieter music does not work: ${why.slice(0, 300)}`); over = true; waiting.splice(0).forEach((w) => w.fail(new Error('no mixer'))); };
  createInterface({ input: helper.stdout }).on('line', (line) => { if (!ready) { ready = line === 'ready'; return; } waiting.shift()?.done(line); });
  helper.stderr.on('data', (d) => console.error(`Quieter music: ${String(d).slice(0, 300)}`));
  helper.on('error', (e) => stop(e.message)); helper.on('exit', (code) => stop(`the helper ended with ${code}`)); helper.stdin.on('error', () => {});
  const ask = async (order: string): Promise<string> => {
    if (!ready || over) throw new Error('no mixer');
    const line = await new Promise<string>((done, fail) => { waiting.push({ done, fail }); helper.stdin.write(`${order}\n`); });
    if (line.startsWith('error')) throw new Error(line);
    return line;
  };
  return {
    down: async (port, inside) => await ask(`down ${port} ${inside ? 1 : 0}`) === 'outside',
    up: async () => { await ask('up'); }, hush: async () => { await ask('hush'); },
    say: async (wav) => { await ask(`say ${Buffer.from(wav).toString('base64')}`); },
    close: () => { over = true; helper.stdin.end(); }, // it brings the music back first
  };
}
