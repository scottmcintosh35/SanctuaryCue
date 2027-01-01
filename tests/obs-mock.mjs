// A stand-in for OBS Studio's WebSocket server (protocol v5) for the tests: it checks the password the way OBS does,
// has scenes, studio mode, inputs, streaming and statistics, sends the events OBS sends, and remembers every scene
// SanctuaryCue switches to. It can be made to stop answering (mute) or be closed, as when OBS hangs or is shut.
import http from 'node:http';
import crypto from 'node:crypto';

export function startMockObs(port, password = 'test-password', o = {}) {
  const scenes = ['Pre-service', 'Main', 'Video', ...(o.scenes || [])], switched = [], inputs = new Map(), items = new Map(scenes.map(s => [s, []])), asked = {};
  let current = o.current || scenes[0], preview = '', studio = false, streaming = false, waiting = false, frames = 0, bytes = 0, mute = false;
  const b64 = s => crypto.createHash('sha256').update(s).digest('base64');
  const frame = str => { const p = Buffer.from(str), n = p.length;
    const h = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.from([0x81, 127, 0, 0, 0, 0, n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255]);
    return Buffer.concat([h, p]); };
  const sockets = new Set(), ready = new Set();
  const event = (eventType, eventData) => { for (const s of ready) if (!mute) s.write(frame(JSON.stringify({ op: 5, d: { eventType, eventIntent: 1, eventData } }))); };
  const srv = http.createServer((q, r) => { r.writeHead(426); r.end(); });
  const no = comment => { const e = new Error(comment); e.no = true; return e; };
  const has = s => { if (!scenes.includes(s)) throw no(`No source was found by the name of \`${s}\`.`); return s; };
  const API = {
    GetSceneList: () => ({ currentProgramSceneName: current, currentPreviewSceneName: studio ? preview : null, scenes: scenes.map((s, i) => ({ sceneName: s, sceneIndex: scenes.length - 1 - i })).reverse() }),
    SetCurrentProgramScene: d => { has(d.sceneName); current = d.sceneName; switched.push(current); event('CurrentProgramSceneChanged', { sceneName: current }); },
    SetCurrentPreviewScene: d => { if (!studio) throw no('Studio mode is not active.'); preview = has(d.sceneName); event('CurrentPreviewSceneChanged', { sceneName: preview }); },
    SetStudioModeEnabled: d => { studio = !!d.studioModeEnabled; preview = studio ? current : ''; event('StudioModeStateChanged', { studioModeEnabled: studio }); },
    TriggerStudioModeTransition: () => { if (!studio) throw no('Studio mode is not active.'); [current, preview] = [preview, current]; switched.push(current); event('CurrentProgramSceneChanged', { sceneName: current }); event('CurrentPreviewSceneChanged', { sceneName: preview }); },
    GetStreamStatus: () => { if (streaming) { frames += 300; bytes += 3750000; } return { outputActive: streaming, outputReconnecting: waiting, outputDuration: frames * 16, outputCongestion: 0.1, outputBytes: bytes, outputSkippedFrames: 0, outputTotalFrames: frames }; },
    GetRecordStatus: () => ({ outputActive: false, outputPaused: false, outputDuration: 0, outputBytes: 0 }),
    GetStats: () => ({ cpuUsage: 5, memoryUsage: 300, availableDiskSpace: 200000, activeFps: 60, averageFrameRenderTime: 1, renderSkippedFrames: 0, renderTotalFrames: 1000, outputSkippedFrames: 0, outputTotalFrames: 0 }),
    GetVideoSettings: () => ({ baseWidth: 1920, baseHeight: 1080, outputWidth: 1280, outputHeight: 720, fpsNumerator: 30, fpsDenominator: 1 }),
    GetInputList: () => ({ inputs: [...inputs].map(([inputName, i]) => ({ inputName, inputKind: i.kind, unversionedInputKind: i.kind })) }),
    CreateInput: d => { has(d.sceneName); if (inputs.has(d.inputName)) throw no('A source already exists by that input name.'); inputs.set(d.inputName, { kind: d.inputKind, settings: d.inputSettings }); items.get(d.sceneName).push(d.inputName); return { sceneItemId: 1 }; },
    SetInputSettings: d => { const i = inputs.get(d.inputName); if (!i) throw no('No source was found'); i.settings = d.overlay === false ? d.inputSettings : { ...i.settings, ...d.inputSettings }; },
    GetSceneItemList: d => ({ sceneItems: items.get(has(d.sceneName)).map((sourceName, i) => ({ sourceName, sceneItemId: i + 1 })) }),
    CreateSceneItem: d => { items.get(has(d.sceneName)).push(d.sourceName); return { sceneItemId: 2 }; },
  };
  srv.on('upgrade', (req, sock) => {
    sockets.add(sock); sock.on('close', () => { sockets.delete(sock); ready.delete(sock); }); sock.on('error', () => {});
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const salt = crypto.randomBytes(8).toString('base64'), challenge = crypto.randomBytes(8).toString('base64');
    const send = m => sock.write(frame(JSON.stringify(m)));
    const reply = (d, ok, data, comment) => send({ op: 7, d: { requestType: d.requestType, requestId: d.requestId, requestStatus: ok ? { result: true, code: 100 } : { result: false, code: 600, comment }, ...(data ? { responseData: data } : {}) } });
    send({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1, ...(password ? { authentication: { salt, challenge } } : {}) } });
    let buf = Buffer.alloc(0);
    sock.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 6) {
        let len = buf[1] & 127, off = 2;
        if (len === 126) { if (buf.length < 8) return; len = buf.readUInt16BE(2); off = 4; }
        if (buf.length < off + 4 + len) return;
        const op = buf[0] & 15, mask = buf.subarray(off, off + 4), body = Buffer.from(buf.subarray(off + 4, off + 4 + len)).map((b, i) => b ^ mask[i % 4]);
        buf = buf.subarray(off + 4 + len);
        if (op === 8) { sock.end(); return; }
        if (mute) continue;
        const m = JSON.parse(body.toString());
        if (m.op === 1) {
          if (password && m.d.authentication !== b64(b64(password + salt) + challenge)) { sock.end(Buffer.from([0x88, 2, 0x0f, 0xa9])); return; }   // 4009: wrong password
          ready.add(sock); send({ op: 2, d: { negotiatedRpcVersion: 1 } });
        } else if (m.op === 6) {
          const f = API[m.d.requestType]; asked[m.d.requestType] = (asked[m.d.requestType] || 0) + 1;
          if (!f) { reply(m.d, false, null, 'unknown request'); continue; }
          try { reply(m.d, true, f(m.d.requestData || {})); } catch (e) { reply(m.d, false, null, e.message); }
        }
      }
    });
  });
  return new Promise(res => srv.listen(port, '127.0.0.1', () => res({
    switched, current: () => current, preview: () => preview, studio: () => studio, inputs, items, asked,
    choose: s => { current = s; event('CurrentProgramSceneChanged', { sceneName: s }); },   // the operator clicks a scene in OBS itself
    stream: (on, state = on ? 'STARTED' : 'STOPPED') => { streaming = on; waiting = state === 'RECONNECTING'; event('StreamStateChanged', { outputActive: on && !/^RECONN/.test(state), outputState: 'OBS_WEBSOCKET_OUTPUT_' + state }); },
    mute: on => { mute = on; }, clients: () => sockets.size,
    close: () => { for (const s of sockets) s.destroy(); srv.close(); }
  })));
}
