const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.qq.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' },
  ],
};

const $status = document.getElementById('status');
const $preview = document.getElementById('preview');
const $start = document.getElementById('start');
const $stop = document.getElementById('stop');

let ws = null;
let pc = null;
let localStream = null;

function log(msg) {
  console.log('[client]', msg);
  $status.textContent = msg;
}

function connectWS() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}`);

  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ type: 'join', role: 'client' }));
    log('시그널링 연결됨, 상대(Server) 대기 중…');
  });

  ws.addEventListener('message', async (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'ready') {
      await startPeer();
    } else if (msg.type === 'answer') {
      if (pc) await pc.setRemoteDescription(msg.sdp);
    } else if (msg.type === 'ice') {
      try { if (pc) await pc.addIceCandidate(msg.candidate); }
      catch (err) { console.warn('addIceCandidate', err); }
    } else if (msg.type === 'peer-left') {
      log('Server가 나갔습니다. 재접속 대기 중…');
      closePeer();
    }
  });

  ws.addEventListener('close', () => log('시그널링 연결 종료'));
  ws.addEventListener('error', () => log('시그널링 오류'));
}

async function startCamera() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  } catch (err) {
    log('카메라 접근 실패: ' + err.message);
    return;
  }
  $preview.srcObject = localStream;
  $start.disabled = true;
  $stop.disabled = false;
  connectWS();
}

async function startPeer() {
  if (!localStream) return;
  closePeer();

  pc = new RTCPeerConnection(ICE_CONFIG);
  localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));

  pc.onicecandidate = (e) => {
    if (e.candidate) ws.send(JSON.stringify({ type: 'ice', candidate: e.candidate }));
  };
  pc.onconnectionstatechange = () => log(`P2P 상태: ${pc.connectionState}`);

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  ws.send(JSON.stringify({ type: 'offer', sdp: offer }));
  log('offer 전송, 응답 대기…');
}

function closePeer() {
  if (pc) {
    try { pc.close(); } catch {}
    pc = null;
  }
}

function stopAll() {
  closePeer();
  if (localStream) {
    localStream.getTracks().forEach((t) => t.stop());
    localStream = null;
  }
  if (ws) {
    try { ws.close(); } catch {}
    ws = null;
  }
  $preview.srcObject = null;
  $start.disabled = false;
  $stop.disabled = true;
  log('중지됨');
}

$start.addEventListener('click', startCamera);
$stop.addEventListener('click', stopAll);
