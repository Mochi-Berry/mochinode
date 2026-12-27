/*
 * lib/process.js — process helpers for the mochinode loader.
 *
 * The loader (node_modules/src/index.js) imports
 *   { exec, run, execOrThrow, bytesToString } from './lib/process.js'
 * but that file was missing from uploads (node_modules/lib/ was empty),
 * so the whole loader failed to import on Linux. This is the missing
 * module, implemented on the engine's mbjs:os / mbjs:std surface only.
 * Install at: mochinode/node_modules/src/lib/process.js
 */
import * as std from 'mbjs:std';
import * as os from 'mbjs:os';

export function bytesToString(bytes) {
    if (typeof bytes === 'string') return bytes;
    if (bytes === null || bytes === undefined) return '';
    const view = bytes instanceof ArrayBuffer
        ? new Uint8Array(bytes)
        : new Uint8Array(bytes.buffer || bytes, bytes.byteOffset || 0,
                         bytes.byteLength !== undefined ? bytes.byteLength : bytes.length);
    let out = '';
    const CHUNK = 8192;
    for (let i = 0; i < view.length; i += CHUNK)
        out += String.fromCharCode.apply(null, view.subarray(i, i + CHUNK));
    /* bytes are UTF-8; decode when the engine provides TextDecoder */
    if (typeof TextDecoder !== 'undefined') {
        try { return new TextDecoder('utf-8').decode(view); } catch (e) { /* fall through */ }
    }
    return out;
}

function toArgv(cmd) {
    if (Array.isArray(cmd)) return cmd.map(String);
    const plat = (typeof process !== 'undefined' && process && process.platform) ||
                 globalThis.__MOCHI_PLATFORM__ || 'linux';
    return plat === 'win32' ? ['cmd.exe', '/c', String(cmd)]
                            : ['/bin/sh', '-c', String(cmd)];
}

/* run(cmd, opts?) -> { status, stdout, stderr } ; never throws on exit!=0.
   stdout is captured via a temp file (os.exec has no pipe capture). */
export function run(cmd, opts) {
    const argv = toArgv(cmd);
    const tmp = (std.getenv('TMPDIR') || '/tmp') + '/mochinode-run-' +
                (typeof os.getpid === 'function' ? os.getpid() : 'x') + '-' +
                Math.floor(Math.random() * 1e9) + '.out';
    const fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600);
    if (fd < 0)
        throw new Error('mochinode process.run: cannot open temp file ' + tmp);
    let status;
    try {
        status = os.exec(argv, { block: true, stdout: fd, stderr: fd,
                                 cwd: opts && opts.cwd ? String(opts.cwd) : undefined,
                                 env: opts && opts.env ? opts.env : undefined });
    } finally {
        os.close(fd);
    }
    const stdout = std.loadFile(tmp) || '';
    try { os.remove(tmp); } catch (e) { /* best effort */ }
    return { status: status, stdout: String(stdout), stderr: '' };
}

/* exec(cmd, opts?) -> stdout string; throws on non-zero exit. */
export function exec(cmd, opts) {
    const r = run(cmd, opts);
    if (r.status !== 0)
        throw new Error('mochinode process.exec: exit ' + r.status + ': ' +
                        (Array.isArray(cmd) ? cmd.join(' ') : String(cmd)) +
                        (r.stdout ? '\n' + r.stdout : ''));
    return r.stdout;
}

export function execOrThrow(cmd, opts) {
    return exec(cmd, opts);
}

export default { exec, run, execOrThrow, bytesToString };
