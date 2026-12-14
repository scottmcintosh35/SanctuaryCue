// A stand-in for OBS Studio's WebSocket server (protocol v5) for the tests: it checks the password the
// way OBS does, lists three scenes and remembers every scene SanctuaryCue switches to.
import http from 'node:http';
import crypto from 'node:crypto';

export function startMockObs(port, password = 'test-password') {
  const scenes = ['Pre-service', 'Main', 'Video'], switched = [];
  let current = scenes[0];
  const b64 = s => crypto.createHash('sha256').update(s).digest('base64');
  const frame = str => { const p = Buffer.from(str);
    const h = p.length < 126 ? Buffer.from([0x81, p.length]) : Buffer.from([0x81, 126, p.length >> 8, p.length & 255]);
    return Buffer.concat([h, p]); };
  const sockets = new Set();
  const srv = http.createServer((q, r) => { r.writeHead(426); r.end(); });
  srv.on('upgrade', (req, sock) => {
    sockets.add(sock); sock.on('close', () => sockets.delete(sock)); sock.on('error', () => {});
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const salt = crypto.randomBytes(8).toString('base64'), challenge = crypto.randomBytes(8).toString('base64');
    const send = o => sock.write(frame(JSON.stringify(o)));
    const reply = (d, ok, data, comment) => send({ op: 7, d: { requestType: d.requestType, requestId: d.requestId, requestStatus: ok ? { result: true, code: 100 } : { result: false, code: 600, comment }, ...(data ? { responseData: data } : {}) } });
    send({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1, authentication: { salt, challenge } } });
    let buf = Buffer.alloc(0);
    sock.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 6) {
        let len = buf[1] & 127, off = 2;
        if (len === 126) { len = buf.readUInt16BE(2); off = 4; }
        if (buf.length < off + 4 + len) return;
        const op = buf[0] & 15, mask = buf.subarray(off, off + 4), body = Buffer.from(buf.subarray(off + 4, off + 4 + len)).map((b, i) => b ^ mask[i % 4]);
        buf = buf.subarray(off + 4 + len);
        if (op === 8) { sock.end(); return; }
        const m = JSON.parse(body.toString());
        if (m.op === 1) {
          if (m.d.authentication !== b64(b64(password + salt) + challenge)) { sock.end(Buffer.from([0x88, 2, 0x0f, 0xa9])); return; }   // 4009: wrong password
          send({ op: 2, d: { negotiatedRpcVersion: 1 } });
        } else if (m.op === 6 && m.d.requestType === 'GetSceneList') {
          reply(m.d, true, { currentProgramSceneName: current, scenes: scenes.map((s, i) => ({ sceneName: s, sceneIndex: scenes.length - 1 - i })).reverse() });
        } else if (m.op === 6 && m.d.requestType === 'SetCurrentProgramScene') {
          const name = m.d.requestData?.sceneName;
          if (scenes.includes(name)) { current = name; switched.push(name); reply(m.d, true); } else reply(m.d, false, null, `No scene called ${name}`);
        }
      }
    });
  });
  return new Promise(res => srv.listen(port, '127.0.0.1', () => res({
    switched, current: () => current,
    close: () => { for (const s of sockets) s.destroy(); srv.close(); }
  })));
}
