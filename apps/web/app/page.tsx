'use client';
import { useEffect, useRef, useState } from 'react';
import { angleDeg, Ema, RepCounter } from '@physioai/biomechanics';

const ARMS = { right: [12, 14, 16], left: [11, 13, 15] } as const; // ombro, cotovelo, punho (MediaPipe)
const MIN_CONF = 0.5; // limiar de demonstração, NÃO clínico
const CFG = { flexedBelow: 70, extendedAbove: 150, minPhaseMs: 150 }; // demonstração, NÃO clínico
const META = { app: '0.1.0-poc', algorithm: 'angle2d+ema0.4+rep-hysteresis-v0', model: 'pose_landmarker_lite/float16/1' };
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
type Arm = keyof typeof ARMS;
type Sample = { t: number; angle: number; conf: number };
type Live = { angle: number | null; conf: number; reps: number; status: string };

function save(name: string, mime: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

export default function Page() {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const landmarker = useRef<{ detectForVideo: Function; close: Function } | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const raf = useRef(0);
  const paused = useRef(false);
  const armRef = useRef<Arm>('right');
  const counter = useRef(new RepCounter(CFG));
  const ema = useRef(new Ema(0.4));
  const data = useRef<Sample[]>([]);
  const live = useRef<Live>({ angle: null, conf: 0, reps: 0, status: 'Câmera desligada' });
  const [on, setOn] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [arm, setArm] = useState<Arm>('right');
  const [view, setView] = useState<Live>(live.current);
  const [series, setSeries] = useState<Sample[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef('');
  const lossRef = useRef(0);
  const [token, setToken] = useState(''); // só em memória: some ao recarregar a página
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [patients, setPatients] = useState<{ id: string; pseudonymCode: string }[]>([]);
  const [patientId, setPatientId] = useState('');
  const [newCode, setNewCode] = useState('');
  const [saveMsg, setSaveMsg] = useState('');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [orgName, setOrgName] = useState('');
  const [region, setRegion] = useState<'BR' | 'US'>('BR');

  useEffect(() => {
    const id = setInterval(() => { setView({ ...live.current }); setSeries(data.current.slice(-200)); setElapsed(data.current.length ? data.current[data.current.length - 1].t : 0); }, 150);
    return () => { clearInterval(id); stop(); };
  }, []);

  function suspend(msg: string, now: number, loss = true) {
    if (loss && live.current.status === 'Rastreando') lossRef.current++;
    live.current = { ...live.current, angle: null, status: msg };
    counter.current.update(null, now); ema.current.reset();
  }

  async function start() {
    try {
      live.current.status = 'Carregando modelo local…';
      const { FilesetResolver, PoseLandmarker, DrawingUtils } = await import('@mediapipe/tasks-vision');
      const fileset = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
      const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: '/models/pose_landmarker_lite.task', delegate },
        runningMode: 'VIDEO', numPoses: 1,
      });
      landmarker.current = await make('GPU').catch(() => make('CPU'));
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
      const v = video.current!, c = canvas.current!, ctx = c.getContext('2d')!;
      v.srcObject = stream.current; await v.play();
      c.width = v.videoWidth; c.height = v.videoHeight;
      const du = new DrawingUtils(ctx);
      counter.current.reset(); ema.current.reset(); data.current = []; paused.current = false;
      const t0 = performance.now(); let last = -1;
      setOn(true); setIsPaused(false);
      startedAt.current = new Date().toISOString(); lossRef.current = 0;
      const tick = () => {
        raf.current = requestAnimationFrame(tick);
        if (v.currentTime === last) return;
        last = v.currentTime;
        const now = performance.now();
        const res = landmarker.current!.detectForVideo(v, now);
        ctx.clearRect(0, 0, c.width, c.height);
        const p = res.landmarks[0];
        if (!p) return suspend('Pessoa não detectada — análise pausada', now);
        du.drawConnectors(p, PoseLandmarker.POSE_CONNECTIONS, { color: '#06B6D4', lineWidth: 2 });
        du.drawLandmarks(p, { color: '#14B8A6', radius: 3 });
        const [s, e, w] = ARMS[armRef.current].map((i) => p[i]);
        const conf = Math.min(s.visibility ?? 0, e.visibility ?? 0, w.visibility ?? 0);
        live.current.conf = conf;
        if (paused.current) return suspend('Sessão pausada', now, false);
        if (conf < MIN_CONF) return suspend('Rastreamento insuficiente — análise pausada', now);
        // Coordenadas normalizadas → pixels, para não distorcer o ângulo (x e y têm escalas diferentes).
        const px = (q: { x: number; y: number }) => ({ x: q.x * c.width, y: q.y * c.height });
        const raw = angleDeg(px(s), px(e), px(w));
        if (raw === null) return suspend('Pontos sobrepostos — análise pausada', now);
        const a = ema.current.update(raw);
        const reps = counter.current.update(a, now);
        data.current.push({ t: Math.round(now - t0), angle: +a.toFixed(2), conf: +conf.toFixed(3) });
        live.current = { angle: a, conf, reps, status: 'Rastreando' };
      };
      raf.current = requestAnimationFrame(tick);
    } catch (err) {
      live.current.status = `Erro: ${(err as Error).message}`; stop();
    }
  }

  async function api(path: string, init: RequestInit = {}, tk = token) {
    const res = await fetch(`${API}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...(tk ? { Authorization: `Bearer ${tk}` } : {}) } });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(Array.isArray(json.message) ? json.message.join('; ') : json.message ?? `HTTP ${res.status}`);
    return json;
  }
  async function loadPatients(tk = token) {
    try {
      const list = await api('/patients', {}, tk);
      setPatients(list); if (list[0]) setPatientId((cur) => cur || list[0].id);
    } catch (e) { setSaveMsg(`Falha ao listar pacientes: ${(e as Error).message}`); }
  }
  async function login() {
    try {
      const { token: t } = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }, '');
      setToken(t); setPassword(''); setSaveMsg('Login feito.'); await loadPatients(t);
    } catch (e) { setSaveMsg(`Login falhou: ${(e as Error).message}`); }
  }
  async function register() {
    if (password.length < 12) { setSaveMsg('A senha precisa ter pelo menos 12 caracteres.'); return; }
    try {
      await api('/auth/register', { method: 'POST', body: JSON.stringify({ email, password, orgName, region }) }, '');
      setSaveMsg('Conta criada.'); await login();
    } catch (e) { setSaveMsg(`Cadastro falhou: ${(e as Error).message}`); }
  }
  async function addPatient() {
    try { await api('/patients', { method: 'POST', body: JSON.stringify({ pseudonymCode: newCode }) }); setNewCode(''); await loadPatients(); }
    catch (e) { setSaveMsg(`Cadastro falhou: ${(e as Error).message}`); }
  }
  async function saveSession() {
    const d = data.current;
    if (!token || !patientId) { setSaveMsg('Sessão não enviada à API (faça login e escolha um paciente). Você ainda pode exportar CSV/JSON.'); return; }
    if (!d.length) { setSaveMsg('Sem amostras válidas para salvar.'); return; }
    const angles = d.map((x) => x.angle);
    try {
      await api('/sessions', { method: 'POST', body: JSON.stringify({
        patientId, algorithmVersion: META.app, poseModel: META.model, startedAt: startedAt.current, endedAt: new Date().toISOString(),
        repetitions: counter.current.count, minAngleDeg: Math.min(...angles), maxAngleDeg: Math.max(...angles),
        meanConfidence: +(d.reduce((a, x) => a + x.conf, 0) / d.length).toFixed(3), trackingLossCount: lossRef.current,
        config: { ...CFG, minConfidence: MIN_CONF, arm: armRef.current, algorithm: META.algorithm },
      }) });
      setSaveMsg('Métricas enviadas (pendentes de revisão profissional). Nenhum vídeo foi enviado.');
    } catch (e) { setSaveMsg(`Falha ao enviar métricas: ${(e as Error).message}. Exporte o JSON para não perder os dados.`); }
  }
  async function finish() { await saveSession(); stop(); }

  function stop() {
    cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    landmarker.current?.close(); landmarker.current = null;
    setOn(false); setIsPaused(false);
    live.current = { ...live.current, angle: null, status: 'Câmera desligada' };
  }

  function togglePause() { paused.current = !paused.current; setIsPaused(paused.current); }

  function exportData(kind: 'csv' | 'json') {
    const d = data.current;
    if (!d.length) return;
    const angles = d.map((x) => x.angle);
    if (kind === 'csv') {
      save('physioai-metrics.csv', 'text/csv', 't_ms,angle_deg,confidence\n' + d.map((x) => `${x.t},${x.angle},${x.conf}`).join('\n'));
    } else {
      save('physioai-metrics.json', 'application/json', JSON.stringify({
        disclaimer: 'Experimental. Ângulo aparente 2D; sem finalidade diagnóstica ou prescritiva.',
        ...META, arm: armRef.current, thresholds: CFG, minConfidence: MIN_CONF,
        repetitions: counter.current.count,
        observed: { minDeg: Math.min(...angles), maxDeg: Math.max(...angles), rangeDeg: Math.max(...angles) - Math.min(...angles) },
        samples: d,
      }, null, 2));
    }
  }

  const pts = series.map((s, i) => `${(i / Math.max(series.length - 1, 1)) * 300},${80 - (s.angle / 180) * 80}`).join(' ');
  const ang = view.angle;
  const r = ((ang ?? 180) * Math.PI) / 180;
  const W = { x: 110 + 60 * Math.sin(r), y: 110 - 60 * Math.cos(r) };
  const mm = String(Math.floor(elapsed / 60000)).padStart(2, '0');
  const ss = String(Math.floor(elapsed / 1000) % 60).padStart(2, '0');

  return (
    <main>
      <header className="top">
        <b>PhysioAI</b><span className="sub">Motion Studio · análise de movimento em tempo real</span>
        {on && <span className="live">● AO VIVO</span>}
      </header>
      <div className="warn">Tecnologia experimental, sem finalidade diagnóstica ou prescritiva. O ângulo é uma estimativa aparente em 2D, não goniometria clínica. O vídeo é processado neste dispositivo e não é enviado a servidores.</div>
      <div className="split">
        <div className="stage"><video ref={video} playsInline muted /><canvas ref={canvas} />{!on && <div className="idle">Câmera desligada</div>}</div>
        <section className="panel" aria-label="Análise">
          <div className="lbl">FLEXÃO / EXTENSÃO DO COTOVELO</div>
          <div className="hero">{ang === null ? '—' : `${Math.round(ang)}°`}</div>
          <div className="chip" role="status">{view.status}</div>
          <svg viewBox="0 0 240 190" width="100%" height="170" role="img" aria-label="Esquema do braço com o ângulo atual" style={{ opacity: ang === null ? 0.35 : 1 }}>
            <circle cx="90" cy="22" r="12" fill="none" stroke="#475569" strokeWidth="2" />
            <line x1="90" y1="34" x2="90" y2="150" stroke="#475569" strokeWidth="2" />
            <line x1="90" y1="150" x2="72" y2="185" stroke="#475569" strokeWidth="2" /><line x1="90" y1="150" x2="108" y2="185" stroke="#475569" strokeWidth="2" />
            <line x1="90" y1="50" x2="110" y2="50" stroke="#06B6D4" strokeWidth="3" /><line x1="110" y1="50" x2="110" y2="110" stroke="#06B6D4" strokeWidth="3" />
            <line x1="110" y1="110" x2={W.x} y2={W.y} stroke="#06B6D4" strokeWidth="3" />
            <path d={`M 110 88 A 22 22 0 0 1 ${110 + 22 * Math.sin(r)} ${110 - 22 * Math.cos(r)}`} fill="none" stroke="#14B8A6" strokeDasharray="3 3" />
            {[[110, 50], [110, 110], [W.x, W.y]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4.5" fill="#14B8A6" />)}
          </svg>
          <div className="grid">
            <div className="stat"><div className="lbl">CICLOS</div><div className="big">{view.reps}</div></div>
            <div className="stat"><div className="lbl">TEMPO</div><div className="big">{mm}:{ss}</div></div>
            <div className="stat"><div className="lbl">CONFIANÇA</div><div className="big">{(view.conf * 100).toFixed(0)}%</div></div>
          </div>
          <div className="lbl" style={{ marginTop: 8 }}>Articulações medidas: cotovelo. Ombro, punho e quadril: não medidos nesta versão.</div>
        </section>
      </div>
      <div className="card">
        <div className="lbl">SALVAR MÉTRICAS NA API (OPCIONAL) · USE APENAS DADOS SINTÉTICOS E CÓDIGO PSEUDÔNIMO</div>
        {!token ? (
          <div className="row">
            <input aria-label="E-mail" placeholder="e-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
            <input aria-label="Senha" type="password" placeholder="senha" value={password} onChange={(e) => setPassword(e.target.value)} />
            {mode === 'register' && (<>
              <input aria-label="Nome da clínica" placeholder="nome da clínica" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
              <select aria-label="Região dos dados" value={region} onChange={(e) => setRegion(e.target.value as 'BR' | 'US')}>
                <option value="BR">Brasil</option><option value="US">EUA</option>
              </select>
            </>)}
            <button onClick={mode === 'login' ? login : register}>{mode === 'login' ? 'Entrar' : 'Criar conta'}</button>
            <button className="alt" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Quero criar conta' : 'Já tenho conta'}</button>
          </div>
        ) : (
          <div className="row">
            <select aria-label="Paciente" value={patientId} onChange={(e) => setPatientId(e.target.value)}>
              {patients.length === 0 && <option value="">Nenhum paciente</option>}
              {patients.map((p) => <option key={p.id} value={p.id}>{p.pseudonymCode}</option>)}
            </select>
            <input aria-label="Novo código de paciente" placeholder="novo código (ex.: P-0001)" value={newCode} onChange={(e) => setNewCode(e.target.value)} />
            <button className="alt" onClick={addPatient} disabled={!newCode}>Cadastrar</button>
            <button className="alt" onClick={() => { setToken(''); setPatients([]); setPatientId(''); }}>Sair</button>
          </div>
        )}
        <div className="lbl" role="status" style={{ marginTop: 6 }}>{saveMsg}</div>
      </div>
      <div className="row">
        <select aria-label="Braço analisado" value={arm} onChange={(e) => { const a = e.target.value as Arm; setArm(a); armRef.current = a; }}>
          <option value="right">Braço direito</option><option value="left">Braço esquerdo</option>
        </select>
        <button onClick={start} disabled={on}>Iniciar câmera e sessão</button>
        <button className="alt" onClick={togglePause} disabled={!on}>{isPaused ? 'Retomar' : 'Pausar'}</button>
        <button className="alt" onClick={finish} disabled={!on}>Encerrar</button>
        <button className="alt" onClick={() => exportData('csv')}>CSV</button>
        <button className="alt" onClick={() => exportData('json')}>JSON</button>
      </div>
      <div className="card"><div className="lbl">ÂNGULO AO LONGO DO TEMPO (0–180°)</div>
        <svg viewBox="0 0 300 80" width="100%" height="100" role="img" aria-label="Gráfico temporal do ângulo"><polyline fill="none" stroke="#06B6D4" strokeWidth="1.5" points={pts} /></svg>
      </div>
    </main>
  );
}
