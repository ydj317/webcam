const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.qq.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' },
  ],
};

const $status = document.getElementById('status');
const $remote = document.getElementById('remote');

let ws = null;
let pc = null;

function log(msg) {
  console.log('[server]', msg);
  $status.textContent = msg;
}

function connectWS() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}`);

  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ type: 'join', role: 'server' }));
    log('시그널링 연결됨, Client 대기 중…');
  });

  ws.addEventListener('message', async (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'offer') {
      await handleOffer(msg.sdp);
    } else if (msg.type === 'ice') {
      try { if (pc) await pc.addIceCandidate(msg.candidate); }
      catch (err) { console.warn('addIceCandidate', err); }
    } else if (msg.type === 'peer-left') {
      log('Client가 나갔습니다. 재접속 대기 중…');
      closePeer();
    } else if (msg.type === 'ready') {
      log('Client 접속 확인, offer 대기…');
    }
  });

  ws.addEventListener('close', () => log('시그널링 연결 종료'));
  ws.addEventListener('error', () => log('시그널링 오류'));
}

async function handleOffer(sdp) {
  closePeer();
  pc = new RTCPeerConnection(ICE_CONFIG);

  pc.ontrack = (e) => {
    console.log('[server] ontrack', e.track.kind, 'streams=', e.streams.length);
    let stream = $remote.srcObject;
    if (!stream || !(stream instanceof MediaStream)) {
      stream = e.streams[0] || new MediaStream();
      $remote.srcObject = stream;
    }
    if (!stream.getTracks().includes(e.track)) {
      stream.addTrack(e.track);
    }
    $remote.play().catch((err) => log('재생 블록됨, 화면 클릭 필요: ' + err.message));
    log('영상 수신 중');
  };
  pc.onicecandidate = (e) => {
    if (e.candidate) ws.send(JSON.stringify({ type: 'ice', candidate: e.candidate }));
  };
  pc.onconnectionstatechange = () => log(`P2P 상태: ${pc.connectionState}`);

  await pc.setRemoteDescription(sdp);
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  ws.send(JSON.stringify({ type: 'answer', sdp: answer }));
  log('answer 전송');
}

function closePeer() {
  if (pc) {
    try { pc.close(); } catch {}
    pc = null;
  }
  $remote.srcObject = null;
}

connectWS();
