// The LAN, over UDP (react-native-webos-core's dgram): finding Jellyfin servers, and waking one.
import {dgram} from 'react-native-webos-core';

export const hasUdp = !!dgram?.createSocket; // (runtimes before 0.1.3 have no UDP)

// Jellyfin servers on the network: a broadcast to port 7359 ("who is JellyfinServer?", as the
// Android and iOS apps ask), each answering {Address, Id, Name}. onFound(server) for each; stops
// after `ms`, or when the returned function is called.
export function findServers(onFound, ms = 4000) {
  if (!hasUdp) return () => {};
  const socket = dgram.createSocket('udp4');
  const seen = new Set();
  let open = true;
  const stop = () => { if (open) { open = false; socket.close(); } };
  socket.on('message', msg => {
    try {
      const s = JSON.parse(msg.toString());
      if (s.Id && s.Address && !seen.has(s.Id)) {
        seen.add(s.Id);
        onFound({id: s.Id, name: s.Name || s.Address, url: s.Address});
      }
    } catch {}
  });
  socket.on('error', e => console.log('lan', e.message));
  socket.bind(() => {
    socket.setBroadcast(true);
    // twice: a datagram can be lost
    const ask = () => open && socket.send('who is JellyfinServer?', 7359, '255.255.255.255');
    ask();
    setTimeout(ask, 800);
  });
  const timer = setTimeout(stop, ms);
  return () => { clearTimeout(timer); stop(); };
}

// "aa:bb:cc:dd:ee:ff" (or with '-', or none) -> its 6 bytes, or null
export function macBytes(mac) {
  const hex = String(mac ?? '').replace(/[^0-9a-f]/gi, '');
  return hex.length === 12 ? hex.match(/../g).map(h => parseInt(h, 16)) : null;
}

// Wake-on-LAN: the magic packet (6 × 0xFF, then the MAC 16 times) broadcast to ports 9 and 7
export function wake(mac) {
  const bytes = macBytes(mac);
  if (!hasUdp || !bytes) return Promise.resolve(false);
  const packet = new Uint8Array(102).fill(0xff);
  for (let i = 0; i < 16; i++) packet.set(bytes, 6 + i * 6);
  return new Promise(resolve => {
    const socket = dgram.createSocket('udp4');
    socket.on('error', () => {});
    socket.bind(() => {
      socket.setBroadcast(true);
      let left = 2, ok = true;
      const sent = e => { if (e) ok = false; if (--left === 0) { socket.close(); resolve(ok); } };
      socket.send(packet, 9, '255.255.255.255', sent);
      socket.send(packet, 7, '255.255.255.255', sent);
    });
  });
}
