import net from 'node:net';
import tls from 'node:tls';
import { vault } from '../lib/vault.js';

const TIMEOUT_MS = 15000;

function connectSocket(host, port) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port }, () => resolve(socket));
    socket.setTimeout(TIMEOUT_MS);
    socket.on('timeout', () => { socket.destroy(); reject(new Error('Proxy connection timed out')); });
    socket.on('error', (error) => reject(error));
  });
}

function readUntilCloseOrMarker(socket, marker = '\r\n\r\n', timeoutMs = TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    let data = Buffer.alloc(0);
    const timer = setTimeout(() => {
      socket.destroy();
      resolve(data.toString('utf8'));
    }, timeoutMs);
    socket.on('data', (chunk) => {
      data = Buffer.concat([data, chunk]);
      if (marker && data.toString('utf8').includes(marker)) {
        // Allow a little more data for body.
        setTimeout(() => {
          clearTimeout(timer);
          resolve(data.toString('utf8'));
        }, 300);
      }
    });
    socket.on('end', () => {
      clearTimeout(timer);
      resolve(data.toString('utf8'));
    });
    socket.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    socket.on('close', () => {
      clearTimeout(timer);
      resolve(data.toString('utf8'));
    });
  });
}

function basicAuth(username, password) {
  if (!username) return null;
  return `Basic ${Buffer.from(`${username}:${password || ''}`).toString('base64')}`;
}

function parseHttpProxyResponse(raw) {
  const [head, ...bodyParts] = raw.split('\r\n\r\n');
  const body = bodyParts.join('\r\n\r\n');
  const statusLine = head.split('\r\n')[0] || '';
  const match = statusLine.match(/HTTP\/\S+\s+(\d+)/);
  return { status: match ? Number(match[1]) : 0, head, body, raw };
}

async function connectHttpProxy(proxy, targetHost, targetPort) {
  const socket = await connectSocket(proxy.host, proxy.port);
  const auth = basicAuth(proxy.username, proxy.password);
  let request = `CONNECT ${targetHost}:${targetPort} HTTP/1.1\r\nHost: ${targetHost}:${targetPort}\r\n`;
  if (auth) request += `Proxy-Authorization: ${auth}\r\n`;
  request += '\r\n';
  socket.write(request);
  const raw = await readUntilCloseOrMarker(socket, '\r\n\r\n', 10000);
  const parsed = parseHttpProxyResponse(raw);
  if (parsed.status !== 200) {
    socket.destroy();
    throw new Error(`Proxy CONNECT failed: ${parsed.status || 'unknown'} ${parsed.head.split('\r\n')[0] || ''}`.trim());
  }
  return socket;
}

async function readIpInfo(socket, tlsEnabled = false) {
  const stream = tlsEnabled
    ? tls.connect({ socket, servername: 'ip-api.com', rejectUnauthorized: false })
    : socket;
  if (tlsEnabled) {
    await new Promise((resolve, reject) => {
      stream.on('secureConnect', resolve);
      stream.on('error', reject);
    });
  }
  stream.write('GET /json?fields=query,country,countryCode,city,isp HTTP/1.1\r\nHost: ip-api.com\r\nConnection: close\r\n\r\n');
  const raw = await readUntilCloseOrMarker(stream, null, 10000);
  stream.destroy();
  const bodyIndex = raw.indexOf('\r\n\r\n');
  const body = bodyIndex >= 0 ? raw.slice(bodyIndex + 4) : '';
  try {
    return JSON.parse(body.trim());
  } catch {
    // Some proxies return chunked or extra data; try to find JSON.
    const jsonMatch = body.match(/\{.*\}/s);
    if (jsonMatch) return JSON.parse(jsonMatch[0]);
    throw new Error('Invalid proxy response');
  }
}

async function socks5Connect(proxy, targetHost, targetPort) {
  const socket = await connectSocket(proxy.host, proxy.port);
  const hasAuth = Boolean(proxy.username);
  socket.write(Buffer.from(hasAuth ? [5, 2, 0, 2] : [5, 1, 0]));
  const greeting = await readExact(socket, 2);
  if (greeting[0] !== 5) throw new Error('Invalid SOCKS5 greeting');
  if (greeting[1] === 2 && hasAuth) {
    const user = Buffer.from(proxy.username || '');
    const pass = Buffer.from(proxy.password || '');
    socket.write(Buffer.concat([Buffer.from([1, user.length]), user, Buffer.from([pass.length]), pass]));
    const authResult = await readExact(socket, 2);
    if (authResult[1] !== 0) throw new Error('SOCKS5 authentication failed');
  } else if (greeting[1] !== 0) {
    throw new Error('SOCKS5 no acceptable auth method');
  }
  const hostBuf = Buffer.from(targetHost);
  const req = Buffer.concat([
    Buffer.from([5, 1, 0, 3, hostBuf.length]),
    hostBuf,
    Buffer.from([(targetPort >> 8) & 255, targetPort & 255]),
  ]);
  socket.write(req);
  const res = await readExact(socket, 10);
  if (res[1] !== 0) throw new Error('SOCKS5 connect failed');
  return socket;
}

async function socks4Connect(proxy, targetHost, targetPort) {
  // SOCKS4 requires IP; resolve via DNS? Use SOCKS4a for hostname.
  const socket = await connectSocket(proxy.host, proxy.port);
  const hostBuf = Buffer.from(targetHost + '\0');
  const userId = Buffer.from((proxy.username || '') + '\0');
  // SOCKS4a: IP 0.0.0.1
  const req = Buffer.concat([
    Buffer.from([4, 1, (targetPort >> 8) & 255, targetPort & 255]),
    Buffer.from([0, 0, 0, 1]),
    userId,
    hostBuf,
  ]);
  socket.write(req);
  const res = await readExact(socket, 8);
  if (res[1] !== 90) throw new Error('SOCKS4 connect failed');
  return socket;
}

function readExact(socket, size) {
  return new Promise((resolve, reject) => {
    let data = Buffer.alloc(0);
    const onData = (chunk) => {
      data = Buffer.concat([data, chunk]);
      if (data.length >= size) {
        socket.removeListener('data', onData);
        resolve(data.subarray(0, size));
      }
    };
    socket.on('data', onData);
    socket.on('error', reject);
    socket.on('close', () => reject(new Error('Socket closed before enough data')));
    setTimeout(() => reject(new Error('Socket read timed out')), TIMEOUT_MS);
  });
}

export async function checkProxy(proxyInput, vaultInstance = vault) {
  const proxy = { ...proxyInput };
  if (proxy.passwordEncrypted && !proxy.password) {
    proxy.password = vaultInstance.decrypt(proxy.passwordEncrypted);
  }
  const started = Date.now();
  try {
    let socket;
    if (proxy.type === 'socks4') socket = await socks4Connect(proxy, 'ip-api.com', 80);
    else if (proxy.type === 'socks5') socket = await socks5Connect(proxy, 'ip-api.com', 80);
    else socket = await connectHttpProxy(proxy, 'ip-api.com', 80);
    const info = await readIpInfo(socket, false);
    const latencyMs = Date.now() - started;
    return {
      ok: true,
      exitIp: info.query || null,
      country: info.country || null,
      countryCode: info.countryCode || null,
      city: info.city || null,
      isp: info.isp || null,
      latencyMs,
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      exitIp: null,
      country: null,
      countryCode: null,
      city: null,
      isp: null,
      latencyMs: null,
      error: error.message,
    };
  }
}
