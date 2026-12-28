import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  CloudUpload,
  Hand,
  Heart,
  History,
  Home,
  Languages,
  LoaderCircle,
  LogOut,
  Menu,
  MessageCircle,
  MoreHorizontal,
  PenLine,
  Play,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Undo2,
  UserRound,
  Users,
  Wind,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, clearSessionTokens, getStoredToken, setSessionTokens } from './api.js';
import {
  drawSmoothStroke,
  installMotorAssist,
  loadMotorPrefs,
  saveMotorPrefs,
  smoothScrollBy,
  TremorSmoother,
} from './motorAssist.js';
import { STROKE_TEMPLATES } from '../core/stroke-mapping.js';
import { drawGuidedAnimationFrame, drawTracingGuide } from './core/trace-guide.js';
import './style.css';
import './practice-canvas.css';

const fmt = (d) => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const yourself = 'yourself';

function AmbientBackdrop() {
  return (
    <div className="ambient-bg" aria-hidden="true">
      <div className="ambient-orb orb-1" />
      <div className="ambient-orb orb-2" />
      <div className="ambient-orb orb-3" />
    </div>
  );
}

function ScrollAssistDock({ enabled }) {
  if (!enabled) return null;
  return (
    <div className="scroll-assist-dock" role="group" aria-label="Smooth scroll controls">
      <button
        type="button"
        className="scroll-step-btn"
        title="Scroll up smoothly"
        aria-label="Scroll up smoothly"
        onClick={() => smoothScrollBy(-Math.round(window.innerHeight * 0.62))}
      >
        <ArrowUp size={19} />
      </button>
      <button
        type="button"
        className="scroll-step-btn"
        title="Scroll down smoothly"
        aria-label="Scroll down smoothly"
        onClick={() => smoothScrollBy(Math.round(window.innerHeight * 0.62))}
      >
        <ArrowDown size={19} />
      </button>
    </div>
  );
}

function App() {
  const [token, setToken] = useState(getStoredToken);
  const [user, setUser] = useState(null);
  const [page, setPage] = useState('dashboard');
  const [practiceSequence, setPracticeSequence] = useState(0);
  const [lang, setLang] = useState('English');
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [motorPrefs, setMotorPrefs] = useState(loadMotorPrefs);
  const motorPrefsRef = useRef(motorPrefs);
  const loadIdRef = useRef(0);

  useEffect(() => {
    motorPrefsRef.current = motorPrefs;
    saveMotorPrefs(motorPrefs);
  }, [motorPrefs]);

  useEffect(() => installMotorAssist(() => motorPrefsRef.current), []);

  const updateMotorPrefs = (patch) => setMotorPrefs((prev) => ({ ...prev, ...patch }));

  const logout = (notice = '') => {
    loadIdRef.current += 1;
    clearSessionTokens();
    setToken(null);
    setUser(null);
    setData(null);
    setMsg('');
    setLoadErr('');
    setMenuOpen(false);
    setPage('dashboard');
    setLang('English');
    setAuthNotice(typeof notice === 'string' ? notice : '');
  };

  const load = (requestedTarget) => {
    const reqId = ++loadIdRef.current;
    setLoadErr('');
    const query = requestedTarget ? `?target=${encodeURIComponent(requestedTarget)}` : '';
    return api('/dashboard' + query)
      .then((d) => {
        if (reqId !== loadIdRef.current) return null;
        setData(d);
        setUser(d.user);
        if (d.user?.preferred_language && d.user.preferred_language !== 'Both') {
          setLang(d.user.preferred_language);
        }
        return d;
      })
      .catch((e) => {
        if (reqId !== loadIdRef.current) return null;
        if (e.status === 401) {
          logout(e.message || 'Please sign in again.');
          return null;
        }
        setLoadErr(e.message || 'Could not load your practice space.');
        setMsg(e.message || 'Could not load your practice space.');
        return null;
      });
  };

  useEffect(() => {
    const onExpired = (e) => logout(e.detail || 'Please sign in again.');
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  useEffect(() => {
    if (token) load();
  }, [token]);

  const login = (d) => {
    if (!d?.token) return;
    loadIdRef.current += 1;
    setSessionTokens(d.token, d.refreshToken);
    setData(null);
    setMsg('');
    setLoadErr('');
    setAuthNotice('');
    setPage('dashboard');
    setUser(d.user || null);
    if (d.user?.preferred_language && d.user.preferred_language !== 'Both') {
      setLang(d.user.preferred_language);
    }
    setToken(d.token);
  };

  if (!token) {
    return (
      <>
        <AmbientBackdrop />
        <Auth
          onLogin={login}
          notice={authNotice}
          onClearNotice={() => setAuthNotice('')}
          steadyMode={motorPrefs.steadyMode}
          onToggleSteady={() => updateMotorPrefs({ steadyMode: !motorPrefs.steadyMode })}
        />
        <ScrollAssistDock enabled={motorPrefs.steadyMode} />
      </>
    );
  }

  if (!user || !data) {
    if (loadErr) {
      return (
        <>
          <AmbientBackdrop />
          <div className="loading">
            <div className="panel loading-error">
              <CircleHelp size={24} />
              <b>Could not open your practice space</b>
              <p>{loadErr}</p>
              <div className="loading-actions">
                <button type="button" className="btn-primary" onClick={load}>
                  Try again
                </button>
                <button type="button" className="ghost-btn" onClick={() => logout()}>
                  Sign out
                </button>
              </div>
            </div>
          </div>
        </>
      );
    }
    return (
      <>
        <AmbientBackdrop />
        <div className="loading">
          <LoaderCircle className="spin" size={20} /> Loading your practice space…
        </div>
      </>
    );
  }

  const nav = [
    ['dashboard', 'Overview', Home],
    ['assessment', 'Assessment', PenLine],
    ['exercise', 'Practice', Target],
    ['progress', 'Progress', TrendingUp],
    ['history', 'My samples', History],
    ['assistant', 'Practice guide', MessageCircle],
    ['therapist', 'Care team', Users],
    ['settings', 'My profile', Settings],
  ];

  return (
    <>
      <AmbientBackdrop />
      <div className="app-shell">
        {menuOpen && <div className="drawer-backdrop" onClick={() => setMenuOpen(false)} />}
        <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
          <div className="brand">
            <div className="brand-mark">
              <PenLine size={20} />
            </div>
            <div>
              <b>Stroke &amp; Script</b>
              <small>YOUR PRACTICE SPACE</small>
            </div>
          </div>
          <div className="side-label">MENU</div>
          <nav>
            {nav.map(([id, label, Icon]) => (
              <button
                type="button"
                key={id}
                className={`nav-item ${page === id ? 'active' : ''}`}
                onClick={() => {
                  setPage(id);
                  setMsg('');
                  setMenuOpen(false);
                }}
              >
                <Icon size={19} />
                <span>{label}</span>
                {page === id && <i />}
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="care-card">
              <div className="care-icon">
                <Heart size={18} />
              </div>
              <b>
                Every small step
                <br />
                is still a step.
              </b>
              <p>Practice at your own pace. Take breaks whenever you need.</p>
            </div>
            <button
              type="button"
              className="profile-switch"
              onClick={() => {
                setPage('settings');
                setMenuOpen(false);
              }}
            >
              <div className="avatar">{user.full_name?.[0] || 'P'}</div>
              <div className="switch-copy">
                <b>{user.full_name}</b>
                <small>My profile</small>
              </div>
              <MoreHorizontal size={18} />
            </button>
          </div>
        </aside>

        <main className="main">
          <header className="topbar">
            <button
              type="button"
              className="mobile-menu"
              aria-label="Open menu"
              onClick={() => setMenuOpen((o) => !o)}
            >
              <Menu size={20} />
            </button>
            <div className="crumb">
              My space <ChevronRight size={15} /> <b>{nav.find((n) => n[0] === page)?.[1]}</b>
            </div>
            <div className="top-actions">
              <div className="today-chip">
                <CalendarDays size={15} />
                {new Date().toLocaleDateString(undefined, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                })}
              </div>
              <button
                type="button"
                className={`steady-toggle ${motorPrefs.steadyMode ? 'on' : ''}`}
                title="Steady mode widens button touch zones, filters shaky taps, and smooths scrolling"
                onClick={() => updateMotorPrefs({ steadyMode: !motorPrefs.steadyMode })}
              >
                <Hand size={16} />
                {motorPrefs.steadyMode ? 'Steady on' : 'Steady off'}
              </button>
              <button
                type="button"
                className="language-select"
                onClick={() => setLang(lang === 'English' ? 'Tamil' : 'English')}
              >
                <Languages size={16} />
                {lang}
                <ChevronDown size={14} />
              </button>
              <button
                type="button"
                className="icon-btn"
                title="Sign out"
                aria-label="Sign out"
                onClick={() => logout()}
              >
                <LogOut size={18} />
              </button>
            </div>
          </header>

          {msg && (
            <div className="notice" role="status">
              <CircleHelp size={18} />
              <span>{msg}</span>
              <button type="button" aria-label="Dismiss notice" onClick={() => setMsg('')}>
                ×
              </button>
            </div>
          )}

          <div className="content">
            {page === 'dashboard' && <Dashboard data={data} lang={lang} setPage={setPage} />}
            {page === 'assessment' && (
              <CanvasPanel
                kind="assessment"
                language={lang}
                onLanguage={setLang}
                smoothingMode={motorPrefs.steadyMode ? motorPrefs.strokeSmoothing : 'off'}
                onSmoothingChange={(strokeSmoothing) => updateMotorPrefs({ strokeSmoothing })}
                onSaved={(sample) => {
                  setData((d) => ({ ...d, samples: [sample, ...d.samples] }));
                  setPage('results');
                }}
                setMsg={setMsg}
              />
            )}
            {page === 'results' && <Results sample={data.samples[0]} setPage={setPage} />}
            {page === 'exercise' && (
              <Exercise
                key={practiceSequence}
                data={data}
                language={lang}
                smoothingMode={motorPrefs.steadyMode ? motorPrefs.strokeSmoothing : 'off'}
                done={() => load()}
                onSelectTarget={async (target) => {
                  const refreshed = await load(target);
                  if (refreshed) setPracticeSequence((n) => n + 1);
                }}
                goNext={async () => {
                  const refreshed = await load();
                  if (refreshed) setPracticeSequence((n) => n + 1);
                }}
                showProgress={() => {
                  load();
                  setPage('progress');
                }}
                setMsg={setMsg}
              />
            )}
            {page === 'progress' && <Progress data={data} />}
            {page === 'history' && <HistoryPage samples={data.samples} />}
            {page === 'assistant' && <Assistant language={lang} />}
            {page === 'settings' && (
              <SettingsPage
                user={user}
                motorPrefs={motorPrefs}
                onMotorChange={updateMotorPrefs}
                saved={(u) => {
                  setUser(u);
                  load();
                  setMsg('Your profile has been updated.');
                }}
                setMsg={setMsg}
              />
            )}
            {page === 'therapist' && <Therapist setMsg={setMsg} />}
          </div>

          <footer className="footer">
            <span>
              Stroke &amp; Script <span className="dot">·</span> Your practice, at your pace
            </span>
            <span>
              <ShieldCheck size={14} /> Your samples are private
            </span>
          </footer>
        </main>
      </div>
      <ScrollAssistDock enabled={motorPrefs.steadyMode} />
    </>
  );
}

function Auth({ onLogin, notice, onClearNotice, steadyMode, onToggleSteady }) {
  const [mode, setMode] = useState('login');
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    age: '',
    preferredLanguage: 'English',
    dominantHand: 'Right',
    writingAbility: '',
    writingDifficulty: '',
    consent: false,
  });

  const change = (e) => {
    setForm((prev) => ({
      ...prev,
      [e.target.name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value,
    }));
    if (err) setErr('');
    if (info) setInfo('');
    if (notice) onClearNotice?.();
  };

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setInfo('');
    onClearNotice?.();
    const email = form.email.trim();
    const fullName = form.fullName.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setErr('Please enter a valid email address.');
      return;
    }
    if (mode === 'login') {
      if (!form.password) {
        setErr('Please enter your password.');
        return;
      }
    } else {
      if (fullName.length < 2) {
        setErr('Full name must be at least 2 characters.');
        return;
      }
      if (form.password.length < 10) {
        setErr('Password must be at least 10 characters.');
        return;
      }
      if (form.age !== '') {
        const ageNum = Number(form.age);
        if (!Number.isInteger(ageNum) || ageNum < 1 || ageNum > 120) {
          setErr('Age must be a whole number between 1 and 120.');
          return;
        }
      }
      if (!form.consent) {
        setErr(
          'Please agree to store your writing samples and practice data to create an account.'
        );
        return;
      }
    }

    setBusy(true);
    try {
      const payload =
        mode === 'login'
          ? { email, password: form.password }
          : {
              fullName,
              email,
              password: form.password,
              age: form.age === '' ? undefined : Number(form.age),
              preferredLanguage: form.preferredLanguage,
              dominantHand: form.dominantHand,
              writingAbility: form.writingAbility.trim() || undefined,
              writingDifficulty: form.writingDifficulty.trim() || undefined,
              consent: form.consent,
            };
      const res = await api(mode === 'login' ? '/auth/login' : '/auth/register', {
        method: 'POST',
        auth: false,
        body: JSON.stringify(payload),
      });
      if (res?.requiresConfirmation) {
        setInfo(
          res.message ||
            'Account created! Please check your email to confirm your address, then sign in.'
        );
        setMode('login');
        return;
      }
      if (!res?.token) throw new Error('Unexpected response from server. Please try again.');
      onLogin(res);
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-brand">
        <div className="brand-mark">
          <PenLine size={20} />
        </div>
        <b>Stroke &amp; Script</b>
        <button
          type="button"
          className={`steady-toggle ${steadyMode ? 'on' : ''}`}
          style={{ marginLeft: 'auto' }}
          onClick={onToggleSteady}
        >
          <Hand size={16} />
          {steadyMode ? 'Steady touch on' : 'Steady touch off'}
        </button>
      </div>

      <div className="auth-layout">
        <div className="auth-story">
          <div className="eyebrow">
            <span />
            A LITTLE PRACTICE. YOUR OWN PACE.
          </div>
          <h1>
            Find your rhythm,
            <br />
            <em>one stroke at a time.</em>
          </h1>
          <p>
            A calm, personal space to practise handwriting—built with forgiving buttons, tremor
            smoothing, and gentle pacing designed for recovery.
          </p>
          <div className="story-note">
            <div className="note-avatars">
              <span>A</span>
              <span>ஆ</span>
              <span>↗</span>
            </div>
            <div>
              <b>English &amp; Tamil practice</b>
              <small>Made for the way you write</small>
            </div>
            <div className="note-wave">⌁</div>
          </div>
          <div className="auth-art">
            <div className="art-halo" />
            <div className="art-card">
              <span>TAKE YOUR TIME</span>
              <div className="scribble">
                {form.preferredLanguage === 'Tamil' ? 'அன்புடன்' : 'with care'}
              </div>
              <div className="art-line" />
              <small>A moment for yourself</small>
            </div>
            <div className="floating-dot dot-one" />
            <div className="floating-dot dot-two" />
          </div>
        </div>

        <div className="auth-form-wrap">
          <div className="auth-form-card">
            <div className="form-eyebrow">WELCOME TO YOUR SPACE</div>
            <h2>{mode === 'login' ? 'Welcome back' : 'Let’s get started'}</h2>
            <p className="form-intro">
              {mode === 'login'
                ? 'Pick up where you left off.'
                : 'A few details help us make practice yours.'}
            </p>
            <form onSubmit={submit} className="form-stack">
              {mode === 'register' && (
                <label>
                  Full name
                  <input
                    name="fullName"
                    value={form.fullName}
                    onChange={change}
                    placeholder="Your name"
                    minLength={2}
                    maxLength={120}
                    autoComplete="name"
                    required
                  />
                </label>
              )}
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={change}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  value={form.password}
                  onChange={change}
                  placeholder={
                    mode === 'login' ? 'Enter your password' : 'At least 10 characters'
                  }
                  minLength={mode === 'register' ? 10 : undefined}
                  maxLength={200}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                />
              </label>
              {mode === 'register' && (
                <>
                  <div className="form-row">
                    <label>
                      <span>
                        Your age <span className="optional">optional</span>
                      </span>
                      <input
                        name="age"
                        type="number"
                        min="1"
                        max="120"
                        step="1"
                        value={form.age}
                        onChange={change}
                        placeholder="Age"
                      />
                    </label>
                    <label>
                      Writing hand
                      <select name="dominantHand" value={form.dominantHand} onChange={change}>
                        <option>Right</option>
                        <option>Left</option>
                      </select>
                    </label>
                  </div>
                  <label>
                    Preferred practice language
                    <select
                      name="preferredLanguage"
                      value={form.preferredLanguage}
                      onChange={change}
                    >
                      <option>English</option>
                      <option>Tamil</option>
                      <option>Both</option>
                    </select>
                  </label>
                  <label>
                    <span>
                      What feels difficult when writing? <span className="optional">optional</span>
                    </span>
                    <textarea
                      name="writingDifficulty"
                      value={form.writingDifficulty}
                      onChange={change}
                      rows="2"
                      maxLength={1000}
                      placeholder="Share only what you’re comfortable with"
                    />
                  </label>
                  <label className="consent">
                    <input
                      type="checkbox"
                      name="consent"
                      checked={form.consent}
                      onChange={change}
                      required
                    />
                    <span>I agree to store my writing samples and practice data in my account.</span>
                  </label>
                </>
              )}
              {info && <div className="success-box">{info}</div>}
              {(err || notice) && <div className="error-box">{err || notice}</div>}
              <button type="submit" className="btn-primary full" disabled={busy}>
                {busy ? (
                  <>
                    <LoaderCircle className="spin" size={18} />
                    {mode === 'login' ? 'Signing in…' : 'Creating account…'}
                  </>
                ) : (
                  <>
                    {mode === 'login' ? 'Sign in to your space' : 'Create my space'}
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>
            <div className="form-switch">
              {mode === 'login' ? 'New here?' : 'Already have an account?'}{' '}
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'login' ? 'register' : 'login');
                  setErr('');
                  setInfo('');
                  onClearNotice?.();
                }}
              >
                {mode === 'login' ? 'Create an account' : 'Sign in'}
              </button>
            </div>
            <div className="privacy-foot">
              <ShieldCheck size={16} />
              Your writing belongs to you. Your samples are private.
            </div>
          </div>
        </div>
      </div>

      <div className="auth-footer">
        A companion for practice <span>·</span> Not medical advice
      </div>
    </div>
  );
}

function Header({ eyebrow, title, desc, action }) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">
          <span />
          {eyebrow}
        </div>
        <h1>{title}</h1>
        <p>{desc}</p>
      </div>
      {action}
    </div>
  );
}

const sampleChart = (sessions) =>
  sessions
    .slice(0, 8)
    .reverse()
    .map((s) => ({
      day: fmt(s.completed_at),
      smooth: Number(
        s.accuracy ??
          s.metrics?.componentAssessment?.overallSimilarityPercent ??
          s.metrics?.smoothness ??
          s.score ??
          0
      ),
      consistency: Number(s.metrics?.consistency || 0),
      speed: Number(s.metrics?.speedPxPerSecond || s.metrics?.speed || 0),
    }));

function Dashboard({ data, lang, setPage }) {
  const { user, sessions, samples, exercise: ex } = data;
  const chart = sampleChart(sessions);
  const completed = sessions.length;
  const average = completed
    ? Math.round(sessions.reduce((a, s) => a + Number(s.score || 0), 0) / completed)
    : null;

  return (
    <>
      <Header
        eyebrow="YOUR PRACTICE SPACE"
        title={
          <>
            A good day to begin, <em>{user?.full_name?.split(' ')[0]}.</em>
          </>
        }
        desc="A little practice, at your own pace. Here's where you are today."
        action={
          <button type="button" className="btn-primary" onClick={() => setPage('exercise')}>
            <PenLine size={18} /> Start a practice <ArrowRight size={17} />
          </button>
        }
      />

      <section className="welcome-strip">
        <div className="welcome-icon">
          <Sparkles size={20} />
        </div>
        <div>
          <b>Your practice, your pace.</b>
          <span>There’s no rush today. Pick up where you feel comfortable.</span>
        </div>
        <div className="streak-pill">
          <CalendarDays size={16} />
          {completed} session{completed === 1 ? '' : 's'} logged
        </div>
      </section>

      <div className="stat-grid">
        <Stat
          icon={CheckCircle2}
          label="PRACTICE SESSIONS"
          value={completed}
          hint="sessions completed"
          tone="blue"
        />
        <Stat
          icon={Activity}
          label="WRITING SAMPLES"
          value={samples.length}
          hint="across your languages"
          tone="mint"
        />
        <Stat
          icon={TrendingUp}
          label="RECENT STEADINESS"
          value={average === null ? '—' : `${average}%`}
          hint={average === null ? 'First session is yours to make' : 'from your practice sessions'}
          tone="peach"
        />
        <Stat
          icon={Clock3}
          label="PRACTICE LANGUAGES"
          value={user.preferred_language === 'Both' ? '2' : '1'}
          hint={user.preferred_language === 'Both' ? 'English & Tamil' : user.preferred_language}
          tone="lilac"
        />
      </div>

      <div className="dash-grid">
        <section className="panel focus-panel">
          <div className="panel-head">
            <div>
              <div className="mini-eyebrow">PICKING UP WHERE YOU ARE</div>
              <h3>Today&apos;s practice</h3>
            </div>
            <div className="recommend-icon">
              <Target size={19} />
            </div>
          </div>
          <div className="practice-tag">
            <span />
            {ex.category}
          </div>
          <div className="practice-target" lang={lang === 'Tamil' ? 'ta' : 'en'}>
            {ex.targetDisplay || ex.target}
          </div>
          <p className="practice-why">
            <Sparkles size={16} />
            {ex.reason}
          </p>
          <div className="practice-meta">
            <span>
              <Hand size={15} />
              {ex.assistance}
            </span>
            <span>
              <RotateCcw size={15} />
              {ex.repetitions} rounds
            </span>
            <span>
              <Activity size={15} />
              {['Gentle', 'Easy', 'Steady', 'Focused', 'Stretch'][ex.difficulty - 1]} pace
            </span>
          </div>
          <button type="button" className="btn-primary" onClick={() => setPage('exercise')}>
            Begin this practice <ArrowRight size={17} />
          </button>
        </section>

        <section className="panel chart-panel">
          <div className="panel-head">
            <div>
              <div className="mini-eyebrow">OVER YOUR SESSIONS</div>
              <h3>Your writing steadiness</h3>
            </div>
            <button type="button" className="panel-link" onClick={() => setPage('progress')}>
              See progress <ArrowRight size={15} />
            </button>
          </div>
          {chart.length > 0 ? (
            <div className="chart-wrap">
              <ResponsiveContainer width="100%" height={205}>
                <AreaChart data={chart} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
                  <defs>
                    <linearGradient id="smoothFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#A77CB5" stopOpacity={0.34} />
                      <stop offset="100%" stopColor="#A77CB5" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#E8DFED" strokeDasharray="3 5" vertical={false} />
                  <XAxis
                    dataKey="day"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#706778', fontSize: 12 }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#706778', fontSize: 12 }}
                  />
                  <Tooltip
                    contentStyle={{
                      background: 'rgba(255,255,255,0.92)',
                      border: '1px solid #E8DFED',
                      borderRadius: 14,
                      fontSize: 13,
                      color: '#30283A',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="smooth"
                    name="Steadiness"
                    stroke="#76518A"
                    strokeWidth={3}
                    fill="url(#smoothFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="chart-empty">
              <div className="empty-drawing">
                <PenLine size={22} />
              </div>
              <b>Your writing story starts here</b>
              <span>Complete a practice to see your measured trends over time.</span>
            </div>
          )}
          <div className="chart-legend">
            <span>
              <i className="legend-dot" />
              Steadiness
            </span>
            <span>Based on your canvas strokes</span>
          </div>
        </section>
      </div>

      <div className="lower-grid">
        <section className="panel language-panel">
          <div className="panel-head">
            <div>
              <div className="mini-eyebrow">A LITTLE BIT OF BOTH</div>
              <h3>Your languages</h3>
            </div>
            <Languages size={20} className="soft-icon" />
          </div>
          <LanguageLine
            language="English"
            count={samples.filter((s) => s.language === 'English').length}
            color="blue"
          />
          <LanguageLine
            language="தமிழ்"
            count={samples.filter((s) => s.language === 'Tamil').length}
            color="teal"
          />
          <button type="button" className="text-button" onClick={() => setPage('assessment')}>
            Add a writing sample <ArrowRight size={15} />
          </button>
        </section>

        <section className="panel recent-panel">
          <div className="panel-head">
            <div>
              <div className="mini-eyebrow">YOUR RECENT WORK</div>
              <h3>Latest samples</h3>
            </div>
            <button type="button" className="panel-link" onClick={() => setPage('history')}>
              View history <ArrowRight size={15} />
            </button>
          </div>
          {samples.length ? (
            samples.slice(0, 3).map((s) => (
              <div className="recent-row" key={s.id}>
                <div className="sample-icon">
                  <PenLine size={16} />
                </div>
                <div>
                  <b>{s.prompt || 'Writing sample'}</b>
                  <small>
                    {s.language} · {fmt(s.created_at)}
                  </small>
                </div>
                <div className="recent-score">
                  {s.metrics?.smoothness ?? '—'}
                  <small>steady</small>
                </div>
              </div>
            ))
          ) : (
            <p className="empty-inline">Your first sample will show up here.</p>
          )}
        </section>
      </div>

      <p className="gentle-note">
        <Heart size={16} /> Trends describe writing practice only. They are not a measure of
        neurological recovery.
      </p>
    </>
  );
}

function Stat({ icon: Icon, label, value, hint, tone }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}>
        <Icon size={19} />
      </div>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-hint">{hint}</div>
      <div className={`stat-spark ${tone}`}>⌁</div>
    </div>
  );
}

function LanguageLine({ language, count, color }) {
  return (
    <div className="lang-line">
      <div className={`lang-mark ${color}`}>{language === 'தமிழ்' ? 'அ' : 'Aa'}</div>
      <div className="lang-copy">
        <b>{language}</b>
        <small>
          {count} sample{count === 1 ? '' : 's'}
        </small>
      </div>
      <div className="lang-bar">
        <i style={{ width: `${count ? Math.min(100, 30 + count * 12) : 0}%` }} />
      </div>
      <span className="lang-count">{count}</span>
    </div>
  );
}

function CanvasPanel({
  kind,
  language,
  onLanguage,
  smoothingMode = 'steady',
  onSmoothingChange,
  onSaved,
  setMsg,
}) {
  const ref = useRef(null);
  const rawStrokes = useRef([]);
  const displayStrokes = useRef([]);
  const currentRaw = useRef(null);
  const currentDisplay = useRef(null);
  const smoother = useRef(new TremorSmoother(smoothingMode));
  const undoTimer = useRef(null);

  const [drawing, setDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [strokeCount, setStrokeCount] = useState(0);
  const [prompt, setPrompt] = useState('Take your time.');
  const [file, setFile] = useState(null);
  const [undoBackup, setUndoBackup] = useState(null);

  const prompts =
    language === 'Tamil'
      ? ['அம்மா', 'தமிழ்', 'நான் எழுதுகிறேன்.']
      : ['Take your time.', 'I can do this.', 'A little at a time.'];

  useEffect(() => {
    smoother.current = new TremorSmoother(smoothingMode);
  }, [smoothingMode]);

  useEffect(() => {
    setPrompt(prompts[0]);
  }, [language]);

  const paint = () => {
    const c = ref.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const d = window.devicePixelRatio || 1;
    c.width = r.width * d;
    c.height = r.height * d;
    const x = c.getContext('2d');
    x.scale(d, d);
    x.fillStyle = '#FFFFFF';
    x.fillRect(0, 0, r.width, r.height);
    x.strokeStyle = '#E8DFED';
    x.lineWidth = 1;
    for (let y = 58; y < r.height; y += 60) {
      x.beginPath();
      x.moveTo(0, y);
      x.lineTo(r.width, y);
      x.stroke();
    }
    x.save();
    x.font =
      language === 'Tamil'
        ? '48px "Noto Sans Tamil", sans-serif'
        : 'italic 48px "DM Serif Display", Georgia, serif';
    x.fillStyle = 'rgba(167, 124, 181, 0.22)';
    x.fillText(prompt, Math.max(18, (r.width - x.measureText(prompt).width) / 2), r.height * 0.56);
    x.restore();
    x.strokeStyle = '#76518A';
    x.lineWidth = 3.5;
    x.lineCap = 'round';
    x.lineJoin = 'round';
    for (const s of displayStrokes.current) {
      drawSmoothStroke(x, s);
    }
  };

  useEffect(() => {
    paint();
    const ro = new ResizeObserver(paint);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [prompt, language]);

  useEffect(() => () => clearTimeout(undoTimer.current), []);

  const point = (e) => {
    const r = ref.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now(), pressure: e.pressure };
  };

  const down = (e) => {
    e.preventDefault();
    ref.current.setPointerCapture(e.pointerId);
    setUndoBackup(null);
    const p = point(e);
    smoother.current.reset();
    const sp = smoother.current.filter(p);
    currentRaw.current = [p];
    currentDisplay.current = [sp];
    rawStrokes.current.push(currentRaw.current);
    displayStrokes.current.push(currentDisplay.current);
    setStrokeCount(rawStrokes.current.length);
    setDrawing(true);
    paint();
  };

  const move = (e) => {
    if (!currentRaw.current) return;
    const p = point(e);
    const sp = smoother.current.filter(p);
    currentRaw.current.push(p);
    currentDisplay.current.push(sp);
    paint();
  };

  const up = () => {
    currentRaw.current = null;
    currentDisplay.current = null;
    setDrawing(false);
  };

  const clear = () => {
    if (!rawStrokes.current.length) return;
    setUndoBackup({ raw: rawStrokes.current, display: displayStrokes.current });
    rawStrokes.current = [];
    displayStrokes.current = [];
    currentRaw.current = null;
    currentDisplay.current = null;
    setStrokeCount(0);
    paint();
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndoBackup(null), 6500);
  };

  const undoClear = () => {
    if (!undoBackup) return;
    clearTimeout(undoTimer.current);
    rawStrokes.current = undoBackup.raw;
    displayStrokes.current = undoBackup.display;
    setStrokeCount(rawStrokes.current.length);
    setUndoBackup(null);
    paint();
  };

  const save = async () => {
    if (!rawStrokes.current.length && !file) {
      return setMsg('Write a few strokes first, or choose an image to upload.');
    }
    setBusy(true);
    try {
      const imageData = file
        ? await new Promise((ok, no) => {
            const rd = new FileReader();
            rd.onload = () => ok(rd.result);
            rd.onerror = no;
            rd.readAsDataURL(file);
          })
        : ref.current.toDataURL('image/png');
      const result = await api('/samples', {
        method: 'POST',
        body: JSON.stringify({
          language,
          prompt,
          strokes: rawStrokes.current,
          imageData,
          assessment: kind === 'assessment',
        }),
      });
      onSaved(result);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Header
        eyebrow={kind === 'assessment' ? 'GETTING TO KNOW YOUR WRITING' : 'A MOMENT FOR YOURSELF'}
        title={
          kind === 'assessment' ? (
            <>
              Let’s see how <em>you write.</em>
            </>
          ) : (
            <>
              Write at your <em>own pace.</em>
            </>
          )
        }
        desc="Use your finger, a stylus, or your mouse. Tremor smoothing keeps ink steady while preserving honest stroke metrics."
      />

      <div className="assessment-layout">
        <div className="panel canvas-panel">
          <div className="canvas-toolbar">
            <div className="language-tabs">
              <button
                type="button"
                className={language === 'English' ? 'selected' : ''}
                onClick={() => onLanguage?.('English')}
              >
                English
              </button>
              <button
                type="button"
                className={language === 'Tamil' ? 'selected' : ''}
                onClick={() => onLanguage?.('Tamil')}
              >
                தமிழ்
              </button>
            </div>
            <div className="toolbar-right">
              <button
                type="button"
                className="ghost-btn"
                onClick={() =>
                  onSmoothingChange?.(
                    smoothingMode === 'steady'
                      ? 'gentle'
                      : smoothingMode === 'gentle'
                      ? 'off'
                      : 'steady'
                  )
                }
              >
                <Hand size={16} /> Ink: {smoothingMode}
              </button>
              <button type="button" className="ghost-btn" onClick={clear} disabled={!strokeCount}>
                <RotateCcw size={16} /> Clear
              </button>
            </div>
          </div>

          <div className="prompt-row">
            <div>
              <div className="mini-eyebrow">TODAY’S WRITING PROMPT</div>
              <b lang={language === 'Tamil' ? 'ta' : 'en'}>{prompt}</b>
            </div>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => setPrompt(prompts[(prompts.indexOf(prompt) + 1) % prompts.length])}
            >
              Try another <ArrowRight size={15} />
            </button>
          </div>

          {undoBackup && (
            <div className="undo-bar">
              <span>Canvas cleared safely. Accidentally tapped?</span>
              <button type="button" className="ghost-btn" onClick={undoClear}>
                <Undo2 size={15} /> Undo clear
              </button>
            </div>
          )}

          <div className="canvas-frame">
            <canvas
              ref={ref}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onPointerLeave={up}
              className="writing-canvas"
            />
            <div className="canvas-hint">
              <PenLine size={15} /> Start writing anywhere above the guide
            </div>
          </div>

          <div className="canvas-bottom">
            <span>
              <span className="green-dot" /> {drawing ? 'Writing…' : 'Ready when you are'}
            </span>
            <span>
              <Activity size={15} /> {strokeCount} stroke{strokeCount === 1 ? '' : 's'} captured
            </span>
            <span>
              {rawStrokes.current.flat().some((p) => p.pressure > 0)
                ? 'stylus pressure captured'
                : 'pressure unavailable'}
            </span>
          </div>

          <div className="canvas-actions">
            <label className="upload-btn">
              <CloudUpload size={17} />
              {file ? file.name : 'Upload a sample'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                hidden
              />
            </label>
            <button type="button" className="btn-primary" disabled={busy} onClick={save}>
              {busy ? (
                <LoaderCircle size={18} className="spin" />
              ) : kind === 'assessment' ? (
                'Save & see my results'
              ) : (
                'Save sample'
              )}
              <ArrowRight size={17} />
            </button>
          </div>
        </div>

        <div className="assessment-aside">
          <div className="aside-card aside-warm">
            <div className="aside-icon">
              <Heart size={18} />
            </div>
            <h3>Take your time.</h3>
            <p>
              There’s no timer here. Rest your hand whenever you need a moment. If you clear by
              mistake, you can undo right away.
            </p>
          </div>
          <div className="aside-card">
            <div className="mini-eyebrow">WHAT WE NOTICE</div>
            <ul className="observe-list">
              <li>
                <i />
                How smooth your strokes feel
              </li>
              <li>
                <i />
                How quickly you write
              </li>
              <li>
                <i />
                How consistent the shapes are
              </li>
              <li>
                <i />
                Stylus pressure, when available
              </li>
            </ul>
            <p className="pressure-note">
              Pressure only shows up with a pressure-sensitive pen. It can’t be read from a mouse or
              finger.
            </p>
          </div>
          <div className="aside-safety">
            <ShieldCheck size={17} />
            <span>Your writing stays in your private account.</span>
          </div>
        </div>
      </div>
    </>
  );
}

function Results({ sample, setPage }) {
  if (!sample) {
    return (
      <>
        <Header
          eyebrow="YOUR RESULTS"
          title="Your first sample is waiting."
          desc="Write a sample to see your measured practice results."
        />
        <button type="button" className="btn-primary" onClick={() => setPage('assessment')}>
          Start assessment <ArrowRight size={17} />
        </button>
      </>
    );
  }
  const m = sample.metrics || {};
  const ai = sample.ai_analysis;

  return (
    <>
      <Header
        eyebrow="YOUR WRITING, TODAY"
        title={
          <>
            A first look at <em>your sample.</em>
          </>
        }
        desc="These are observations from this writing session. They describe your practice, not your health."
        action={
          <button type="button" className="btn-primary" onClick={() => setPage('exercise')}>
            See a practice for me <ArrowRight size={17} />
          </button>
        }
      />

      <div className="result-grid">
        {[
          ['Stroke steadiness', m.smoothness ?? '—', 'Measured from direction changes and stroke rhythm'],
          ['Writing pace', m.speed ? `${m.speed} pts/s` : '—', 'Pointer points captured over time'],
          ['Shape consistency', m.consistency ?? '—', 'Variation in size across strokes'],
        ].map(([a, b, c]) => (
          <div className="result-metric" key={a}>
            <div className="mini-eyebrow">{a.toUpperCase()}</div>
            <div className="result-value">
              {b}
              {typeof b === 'number' && <small>/100</small>}
            </div>
            <p>{c}</p>
          </div>
        ))}
      </div>

      <div className="result-bottom">
        <div className="panel ai-panel">
          <div className="panel-head">
            <div>
              <div className="mini-eyebrow">A CLOSER LOOK</div>
              <h3>
                <Sparkles size={19} /> Gemini’s observations
              </h3>
            </div>
          </div>
          {ai ? (
            <>
              <p>{ai.explanation}</p>
              <div className="observation-pills">
                {(ai.focus_areas || []).map((x) => (
                  <span key={x}>{x}</span>
                ))}
              </div>
              <div className="ai-observations">
                {(ai.observations || []).map((x) => (
                  <div key={x}>
                    <Check size={16} />
                    {x}
                  </div>
                ))}
              </div>
              <small className="caution">{ai.confidence_note}</small>
            </>
          ) : (
            <p>AI observations are not available for this sample.</p>
          )}
        </div>

        <div className="panel sample-preview">
          <div className="mini-eyebrow">YOUR SAVED SAMPLE</div>
          <div className="preview-prompt">{sample.prompt}</div>
          <span>
            {sample.language} · {fmt(sample.created_at)}
          </span>
          <div className="pressure-box">
            <Activity size={17} />
            {m.pressureAvailable
              ? `Pressure variation: ${m.pressureVariation}`
              : 'Pressure unavailable for this input'}
          </div>
        </div>
      </div>

      <p className="gentle-note">
        <Heart size={16} /> A single writing sample is just a starting point. Changes across
        repeated sessions are more useful to review.
      </p>
    </>
  );
}

function Exercise({
  data,
  language,
  smoothingMode = 'steady',
  done,
  onSelectTarget,
  goNext,
  showProgress,
  setMsg,
}) {
  const ex = data.exercise;
  const practiceLanguage = ex.language || language;
  const threshold = ex.progressionThreshold || 55;
  const canvas = useRef(null);
  const rawStrokes = useRef([]);
  const displayStrokes = useRef([]);
  const curRaw = useRef(null);
  const curDisplay = useRef(null);
  const smoother = useRef(new TremorSmoother(smoothingMode));
  const submitted = useRef(false);
  const submissionId = useRef(crypto.randomUUID());
  const cursorInCanvas = useRef(false);
  const animRaf = useRef(0);
  const idleTimer = useRef(0);
  const animatingRef = useRef(false);
  const undoTimer = useRef(null);

  const [saving, setSaving] = useState(false);
  const [finished, setFinished] = useState(false);
  const [completedExercise, setCompletedExercise] = useState(null);
  const [strokeCount, setStrokeCount] = useState(0);
  const [sampleMetrics, setMetrics] = useState(null);
  const [isGuiding, setIsGuiding] = useState(false);
  const [undoBackup, setUndoBackup] = useState(null);

  useEffect(() => {
    smoother.current = new TremorSmoother(smoothingMode);
  }, [smoothingMode]);

  const drawCanvasBase = (ctx, width, height) => {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#E8DFED';
    ctx.lineWidth = 1;
    for (let y = 54; y < height; y += 58) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  };

  const drawUserStrokes = (ctx) => {
    ctx.strokeStyle = '#76518A';
    ctx.lineWidth = 3.8;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const s of displayStrokes.current) {
      drawSmoothStroke(ctx, s);
    }
  };

  const renderStatic = () => {
    const c = canvas.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const d = devicePixelRatio || 1;
    c.width = r.width * d;
    c.height = r.height * d;
    const x = c.getContext('2d');
    x.setTransform(d, 0, 0, d, 0, 0);
    drawCanvasBase(x, r.width, r.height);
    drawTracingGuide(x, r.width, r.height, STROKE_TEMPLATES[ex.target]);
    drawUserStrokes(x);
  };

  const stopGuide = () => {
    if (animRaf.current) {
      cancelAnimationFrame(animRaf.current);
      animRaf.current = 0;
    }
    if (idleTimer.current) {
      clearTimeout(idleTimer.current);
      idleTimer.current = 0;
    }
    if (animatingRef.current) {
      animatingRef.current = false;
      setIsGuiding(false);
      renderStatic();
    }
  };

  const scheduleIdleRepeat = () => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    if (cursorInCanvas.current || submitted.current || rawStrokes.current.length > 0) return;
    idleTimer.current = setTimeout(() => {
      if (!cursorInCanvas.current && !submitted.current && rawStrokes.current.length === 0) {
        startGuide({ force: false });
      }
    }, 2200);
  };

  const startGuide = ({ force = false } = {}) => {
    const template = STROKE_TEMPLATES[ex.target];
    if (!template || !canvas.current || submitted.current) return;
    if (!force && (cursorInCanvas.current || rawStrokes.current.length > 0)) return;
    if (animRaf.current) cancelAnimationFrame(animRaf.current);
    if (idleTimer.current) clearTimeout(idleTimer.current);

    animatingRef.current = true;
    setIsGuiding(true);
    const totalDuration = Math.max(1500, template.components.length * 950);
    const startedAt = performance.now();

    const tick = (now) => {
      if (!animatingRef.current || !canvas.current) return;
      if (!force && cursorInCanvas.current) {
        stopGuide();
        return;
      }
      const progress = Math.min(1, (now - startedAt) / totalDuration);
      const c = canvas.current;
      const r = c.getBoundingClientRect();
      const d = devicePixelRatio || 1;
      c.width = r.width * d;
      c.height = r.height * d;
      const x = c.getContext('2d');
      x.setTransform(d, 0, 0, d, 0, 0);
      drawCanvasBase(x, r.width, r.height);
      drawGuidedAnimationFrame(x, r.width, r.height, template, progress);
      drawUserStrokes(x);

      if (progress < 1) {
        animRaf.current = requestAnimationFrame(tick);
      } else {
        animRaf.current = 0;
        animatingRef.current = false;
        setIsGuiding(false);
        renderStatic();
        scheduleIdleRepeat();
      }
    };
    animRaf.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    renderStatic();
    const ro = new ResizeObserver(() => {
      if (!animatingRef.current) renderStatic();
    });
    ro.observe(c);
    startGuide({ force: true });
    return () => {
      ro.disconnect();
      if (animRaf.current) cancelAnimationFrame(animRaf.current);
      if (idleTimer.current) clearTimeout(idleTimer.current);
      clearTimeout(undoTimer.current);
      animatingRef.current = false;
    };
  }, [practiceLanguage, ex.target, ex.sequenceNumber, ex.shouldReplayGuide]);

  const pt = (e) => {
    const r = canvas.current.getBoundingClientRect();
    return {
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      t: performance.now(),
      pressure: e.pointerType === 'pen' ? e.pressure : 0,
    };
  };

  const handleEnter = () => {
    cursorInCanvas.current = true;
    stopGuide();
  };

  const handleLeave = () => {
    cursorInCanvas.current = false;
    if (!curRaw.current && !submitted.current && rawStrokes.current.length === 0) {
      scheduleIdleRepeat();
    }
  };

  const down = (e) => {
    if (submitted.current) return;
    e.preventDefault();
    cursorInCanvas.current = true;
    stopGuide();
    canvas.current.setPointerCapture(e.pointerId);
    setUndoBackup(null);
    const p = pt(e);
    smoother.current.reset();
    const sp = smoother.current.filter(p);
    curRaw.current = [p];
    curDisplay.current = [sp];
    rawStrokes.current.push(curRaw.current);
    displayStrokes.current.push(curDisplay.current);
    setStrokeCount(rawStrokes.current.length);
    renderStatic();
  };

  const move = (e) => {
    if (!curRaw.current) return;
    const p = pt(e);
    const sp = smoother.current.filter(p);
    curRaw.current.push(p);
    curDisplay.current.push(sp);
    renderStatic();
  };

  const up = () => {
    curRaw.current = null;
    curDisplay.current = null;
  };

  const restart = () => {
    if (submitted.current) return;
    if (rawStrokes.current.length) {
      setUndoBackup({ raw: rawStrokes.current, display: displayStrokes.current });
      clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setUndoBackup(null), 6500);
    }
    rawStrokes.current = [];
    displayStrokes.current = [];
    setStrokeCount(0);
    renderStatic();
    if (!cursorInCanvas.current) scheduleIdleRepeat();
  };

  const undoRestart = () => {
    if (!undoBackup) return;
    clearTimeout(undoTimer.current);
    rawStrokes.current = undoBackup.raw;
    displayStrokes.current = undoBackup.display;
    setStrokeCount(rawStrokes.current.length);
    setUndoBackup(null);
    renderStatic();
  };

  async function finish() {
    if (submitted.current || saving || !rawStrokes.current.length) return;
    stopGuide();
    submitted.current = true;
    setSaving(true);
    try {
      const saved = await api('/sessions', {
        method: 'POST',
        body: JSON.stringify({
          submissionId: submissionId.current,
          language: practiceLanguage,
          category: ex.category,
          stage: ex.stage || 'alphabets',
          difficulty: ex.difficulty,
          target: ex.target,
          sourceTarget: ex.sourceTarget,
          sourceLanguage: ex.sourceLanguage,
          repetitions: ex.repetitions,
          strokes: rawStrokes.current,
          reason: ex.reason,
        }),
      });
      setMetrics(saved.metrics);
      setCompletedExercise({ ...ex });
      await done();
      setFinished(true);
    } catch (e) {
      submitted.current = false;
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  }

  const stageLabel =
    ex.stage === 'simple_strokes'
      ? 'Simple strokes'
      : ex.stage === 'complex_strokes'
      ? 'Complex strokes'
      : 'Alphabets';
  const simPercent = sampleMetrics?.componentAssessment?.overallSimilarityPercent;
  const didPass = Number.isFinite(simPercent) && simPercent >= threshold;

  return (
    <>
      <Header
        eyebrow={`PRACTICE ${ex.sequenceNumber || 1} · ${stageLabel.toUpperCase()}`}
        title={
          <>
            Write <em>{ex.targetDisplay || ex.target}</em> at your pace.
          </>
        }
        desc={
          ex.stage === 'simple_strokes'
            ? `Build steady basic stroke control. Reach ${threshold}% accuracy to advance to complex strokes.`
            : ex.stage === 'complex_strokes'
            ? `Practise combined multi-stroke shapes. Reach ${threshold}% accuracy to return to alphabets.`
            : `Draw the letter shown on the canvas. Reach ${threshold}% accuracy to unlock and advance to other practices.`
        }
        action={
          <div className="exercise-counter">
            <span>TARGET ACCURACY</span>
            <b>
              {threshold}% <small>to pass</small>
            </b>
          </div>
        }
      />

      <div className="stage-track">
        <span className={`stage-chip ${ex.stage === 'alphabet_probe' ? 'active' : ''}`}>
          1. Try Alphabet
        </span>
        <span className={`stage-chip ${ex.stage === 'simple_strokes' ? 'active' : ''}`}>
          2. Simple Strokes
        </span>
        <span className={`stage-chip ${ex.stage === 'complex_strokes' ? 'active' : ''}`}>
          3. Complex Strokes
        </span>
        <span className={`stage-chip ${ex.stage === 'alphabets' ? 'active' : ''}`}>
          4. Alphabets
        </span>
      </div>

      <div className="exercise-layout">
        <div className="panel exercise-card">
          <div className="exercise-step">
            <div className="step-number">{String(ex.sequenceNumber || 1).padStart(2, '0')}</div>
            <div>
              <div className="mini-eyebrow">{ex.category?.toUpperCase() || 'TODAY’S FOCUS'}</div>
              <h3>{ex.focus || ex.category}</h3>
            </div>
            <span className="difficulty-badge">
              {['Gentle', 'Easy', 'Steady', 'Focused', 'Stretch'][(ex.difficulty || 1) - 1]} pace
            </span>
          </div>
          <p className="exercise-instruction">
            Watch the animated guiding stroke first—it pauses as soon as your cursor enters the
            canvas and repeats if you step away. Reach {threshold}% accuracy to unlock and try other
            practices.
          </p>

          {Array.isArray(ex.unlockedPractices) && ex.unlockedPractices.length > 0 && (
            <div className="practice-picker" role="group" aria-label="Choose a practice">
              {ex.unlockedPractices.map((item) => (
                <button
                  type="button"
                  key={item.target}
                  disabled={!item.unlocked || saving || finished}
                  className={`practice-pill ${item.target === ex.target ? 'active' : ''} ${
                    item.passed ? 'passed' : ''
                  } ${!item.unlocked ? 'locked' : ''}`}
                  onClick={() =>
                    item.unlocked && item.target !== ex.target && onSelectTarget?.(item.target)
                  }
                  title={
                    item.unlocked
                      ? `Practise ${item.label}`
                      : `Reach ${threshold}% on the previous stage to unlock`
                  }
                >
                  <span>{item.display}</span>
                  {item.passed && <Check size={14} />}
                </button>
              ))}
            </div>
          )}

          <div className="comparison-strip">
            <div>
              <div className="mini-eyebrow">
                {stageLabel.toUpperCase()} · {practiceLanguage.toUpperCase()}
              </div>
              <span className="comparison-reference" lang={practiceLanguage === 'Tamil' ? 'ta' : 'en'}>
                {ex.targetDisplay || ex.target}
              </span>
            </div>
            <div>
              <div className="mini-eyebrow">PASS THRESHOLD</div>
              <span className="comparison-empty">
                {threshold}% accuracy · {ex.assistance}
              </span>
            </div>
          </div>

          {undoBackup && (
            <div className="undo-bar">
              <span>Practice canvas cleared. Need it back?</span>
              <button type="button" className="ghost-btn" onClick={undoRestart}>
                <Undo2 size={15} /> Undo clear
              </button>
            </div>
          )}

          <div className="practice-canvas-wrap">
            <canvas
              ref={canvas}
              onPointerEnter={handleEnter}
              onPointerLeave={handleLeave}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              className="writing-canvas"
            />
            {isGuiding && (
              <span className="guide-status-pill">
                <Play size={13} /> Guiding demo — move cursor here to draw
              </span>
            )}
            <span className="practice-canvas-label">
              <PenLine size={15} /> Your writing space
            </span>
          </div>

          <div className="exercise-actions">
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="ghost-btn"
                onClick={restart}
                disabled={saving || finished || !strokeCount}
              >
                <RotateCcw size={16} /> Clear attempt
              </button>
              <button
                type="button"
                className="ghost-btn"
                disabled={saving || finished || !STROKE_TEMPLATES[ex.target]}
                onClick={() => startGuide({ force: true })}
              >
                <Play size={16} /> Watch guide
              </button>
            </div>
            <button
              type="button"
              disabled={saving || finished || !strokeCount || !STROKE_TEMPLATES[ex.target]}
              className="btn-primary"
              onClick={finish}
            >
              {saving ? <LoaderCircle size={18} className="spin" /> : 'Submit practice'}
              <Check size={17} />
            </button>
          </div>
        </div>

        <aside className="exercise-sidebar">
          <div className="panel why-panel">
            <div className="recommend-icon">
              <Sparkles size={18} />
            </div>
            <div className="mini-eyebrow">WHY THIS PRACTICE</div>
            <p>{ex.reason}</p>
            <div className="reason-divider" />
            <div className="practice-meta vertical">
              <span>
                <Hand size={15} />
                {ex.assistance}
              </span>
              <span>
                <RotateCcw size={15} />
                {ex.repetitions} suggested rounds
              </span>
              <span>
                <Wind size={15} />
                Pass threshold: {threshold}% accuracy
              </span>
            </div>
          </div>
          <div className="aside-card aside-warm">
            <div className="aside-icon">
              <Heart size={18} />
            </div>
            <h3>{ex.shouldReplayGuide ? 'Watch the guide again.' : `Progress at ${threshold}%+.`}</h3>
            <p>
              {ex.shouldReplayGuide
                ? `After multiple attempts below ${threshold}%, the animated guide replays automatically to demonstrate each stroke.`
                : `You don’t need 100% perfection—reaching ${threshold}% accuracy unlocks more practices and advances your stage.`}
            </p>
          </div>
        </aside>
      </div>

      {finished && (
        <div className="modal-backdrop">
          <div className="finish-modal">
            <div className="finish-check">
              <Check size={24} />
            </div>
            <div className="mini-eyebrow">
              PRACTICE {completedExercise?.sequenceNumber || 1} · {didPass ? 'PASSED' : 'KEEP PRACTISING'}
            </div>
            <h2>{didPass ? 'Well done — threshold met!' : 'Keep going — building steady control.'}</h2>
            <p>
              <b>{completedExercise?.targetDisplay || completedExercise?.target}</b> ·{' '}
              {completedExercise?.language}
            </p>
            {sampleMetrics?.componentAssessment?.supported ? (
              <>
                <p className="overall-similarity">
                  Accuracy:{' '}
                  <b>{Number.isFinite(simPercent) ? `${simPercent}%` : 'Not scored'}</b> (target:{' '}
                  {threshold}%)
                </p>
                <div className="component-results">
                  {sampleMetrics.componentAssessment.components.map((component) => (
                    <div className="component-result" key={component.id}>
                      <b>{component.label}</b>
                      <span>
                        {component.status === 'good'
                          ? `Great (${component.similarityPercent}%)`
                          : component.status === 'moderate'
                          ? `Passing (${component.similarityPercent}%)`
                          : `Needs practice (${component.similarityPercent ?? 0}%)`}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p>Practice attempt recorded cleanly.</p>
            )}
            <div className="next-recommendation">
              <div className="mini-eyebrow">WHAT TO PRACTISE NEXT</div>
              <b>
                {ex.category} · {ex.targetDisplay || ex.target}
              </b>
              <p>{ex.reason}</p>
            </div>
            <div className="finish-actions">
              <button type="button" className="ghost-btn" onClick={showProgress}>
                See progress <TrendingUp size={15} />
              </button>
              <button type="button" className="btn-primary" onClick={goNext}>
                {ex.shouldReplayGuide ? 'Watch guide & try again' : 'Go next'}{' '}
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Progress({ data }) {
  const chart = sampleChart(data.sessions);
  const en = data.sessions.filter((s) => s.language === 'English').length;
  const ta = data.sessions.filter((s) => s.language === 'Tamil').length;

  return (
    <>
      <Header
        eyebrow="OVER TIME"
        title={
          <>
            Your practice, <em>in view.</em>
          </>
        }
        desc="Measured writing patterns across your sessions. These trends describe practice only."
      />

      <div className="progress-summary">
        <div>
          <div className="mini-eyebrow">SESSIONS LOGGED</div>
          <b>{data.sessions.length}</b>
          <span>practice sessions</span>
        </div>
        <div>
          <div className="mini-eyebrow">LANGUAGES PRACTISED</div>
          <b>{(en ? 1 : 0) + (ta ? 1 : 0)}</b>
          <span>
            {en ? 'English' : ''}
            {en && ta ? ' & ' : ''}
            {ta ? 'Tamil' : ''}
            {!en && !ta ? 'No sessions yet' : ''}
          </span>
        </div>
        <div>
          <div className="mini-eyebrow">WRITING SAMPLES</div>
          <b>{data.samples.length}</b>
          <span>samples saved</span>
        </div>
      </div>

      <div className="panel progress-chart">
        <div className="panel-head">
          <div>
            <div className="mini-eyebrow">BY PRACTICE SESSION</div>
            <h3>Stroke steadiness</h3>
          </div>
          <span className="chart-unit">Measured score · 0–100</span>
        </div>
        {chart.length ? (
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={chart} margin={{ top: 18, right: 16, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="progressFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#A77CB5" stopOpacity={0.36} />
                  <stop offset="100%" stopColor="#A77CB5" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#E8DFED" strokeDasharray="3 5" vertical={false} />
              <XAxis
                dataKey="day"
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#706778', fontSize: 12 }}
              />
              <YAxis
                domain={[0, 100]}
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#706778', fontSize: 12 }}
              />
              <Tooltip
                contentStyle={{
                  background: 'rgba(255,255,255,0.92)',
                  border: '1px solid #E8DFED',
                  borderRadius: 14,
                  fontSize: 13,
                  color: '#30283A',
                }}
              />
              <Area
                type="monotone"
                dataKey="smooth"
                name="Steadiness"
                stroke="#76518A"
                strokeWidth={3}
                fill="url(#progressFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="chart-empty tall">
            <div className="empty-drawing">
              <TrendingUp size={22} />
            </div>
            <b>Your trend starts with a practice</b>
            <span>Complete a session and your measured steadiness will appear here.</span>
          </div>
        )}
      </div>

      <div className="panel metric-explain">
        <div className="mini-eyebrow">WHAT THESE MEASURES MEAN</div>
        <div className="explain-grid">
          <div>
            <Activity size={18} />
            <b>Steadiness</b>
            <span>Variation in the trajectory of your pointer strokes.</span>
          </div>
          <div>
            <Clock3 size={18} />
            <b>Writing pace</b>
            <span>Pointer points captured per second while writing.</span>
          </div>
          <div>
            <Activity size={18} />
            <b>Shape consistency</b>
            <span>How much stroke size varies across one sample.</span>
          </div>
        </div>
      </div>

      <p className="gentle-note">
        <Heart size={16} /> Progress charts are descriptive writing measures, not evidence of
        clinical change or neurological recovery.
      </p>
    </>
  );
}

function HistoryPage({ samples }) {
  return (
    <>
      <Header
        eyebrow="YOUR WRITING, KEPT PRIVATE"
        title={
          <>
            Every sample has <em>a story.</em>
          </>
        }
        desc="Revisit the writing you’ve shared with your practice space."
      />
      <div className="history-list">
        {samples.length ? (
          samples.map((s, i) => (
            <div className="panel history-card" key={s.id}>
              <div className="history-date">
                <div className="history-calendar">
                  <CalendarDays size={18} />
                </div>
                <b>{fmt(s.created_at)}</b>
                <small>
                  {new Date(s.created_at).toLocaleTimeString(undefined, {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </small>
              </div>
              <div className="history-sample">
                <div className="mini-eyebrow">
                  {s.language} · {s.prompt ? 'PROMPT' : 'SAMPLE'}
                </div>
                <b lang={s.language === 'Tamil' ? 'ta' : 'en'}>
                  {s.prompt || 'Free writing sample'}
                </b>
                <span>
                  {s.ai_analysis ? 'Gemini observations saved' : 'Measured writing metrics saved'}
                </span>
              </div>
              <div className="history-metrics">
                <span>
                  <Activity size={15} />
                  {s.metrics?.smoothness ?? '—'} <small>steadiness</small>
                </span>
                <span>
                  <Activity size={15} />
                  {s.metrics?.consistency ?? '—'} <small>consistency</small>
                </span>
                <span>
                  <Clock3 size={15} />
                  {s.metrics?.speed ?? '—'} <small>pts/sec</small>
                </span>
              </div>
              <div className="history-mark">{String(i + 1).padStart(2, '0')}</div>
            </div>
          ))
        ) : (
          <div className="panel history-empty">
            <div className="empty-drawing">
              <BookOpen size={22} />
            </div>
            <h3>Your first sample is waiting.</h3>
            <p>Complete an assessment or save a writing sample to see it here.</p>
          </div>
        )}
      </div>
      <p className="gentle-note">
        <ShieldCheck size={16} /> Samples are only visible in your account and to therapists
        assigned to you.
      </p>
    </>
  );
}

function Assistant({ language }) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState('');
  const [err, setErr] = useState('');

  async function ask(e) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setAnswer('');
    try {
      const r = await api('/assistant', {
        method: 'POST',
        body: JSON.stringify({ question, language }),
      });
      setAnswer(r.answer);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Header
        eyebrow="A HELPFUL COMPANION"
        title={
          <>
            A question on your <em>mind?</em>
          </>
        }
        desc="Ask about your writing practice, measurements, or how to use this space."
      />
      <div className="assistant-layout">
        <div className="panel assistant-panel">
          <div className="assistant-symbol">
            <MessageCircle size={22} />
          </div>
          <div className="mini-eyebrow">GEMINI PRACTICE GUIDE</div>
          <h3>Here to help you understand.</h3>
          <p>
            This guide can explain measured practice results and how the exercises work. It can’t
            diagnose or replace advice from your care team.
          </p>
          <form onSubmit={ask} className="assistant-form">
            <label htmlFor="ask">Your question</label>
            <textarea
              id="ask"
              rows="4"
              maxLength="1500"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="For example: Why did I get curved lines today?"
            />
            <div className="assistant-submit">
              <span>{question.length}/1500</span>
              <button type="submit" className="btn-primary" disabled={busy || !question.trim()}>
                {busy ? <LoaderCircle size={17} className="spin" /> : 'Ask the guide'}
                <ArrowRight size={17} />
              </button>
            </div>
          </form>
          {err && <div className="error-box" style={{ marginTop: 14 }}>{err}</div>}
          {answer && (
            <div className="assistant-answer">
              <div className="mini-eyebrow">A NOTE FOR YOU</div>
              <p>{answer}</p>
            </div>
          )}
        </div>

        <div className="assistant-side">
          <div className="aside-card">
            <div className="mini-eyebrow">THINGS YOU CAN ASK</div>
            {[
              'What does stroke steadiness mean?',
              'Why did this exercise appear for me?',
              'How do I switch to Tamil practice?',
              'How can I save a handwriting sample?',
            ].map((q) => (
              <button
                type="button"
                className="suggestion"
                key={q}
                onClick={() => setQuestion(q)}
              >
                <span>{q}</span>
                <ArrowRight size={16} />
              </button>
            ))}
          </div>
          <div className="aside-card aside-warm">
            <div className="aside-icon">
              <Heart size={18} />
            </div>
            <h3>Your care team knows you best.</h3>
            <p>This practice guide offers platform help, not medical advice or treatment.</p>
          </div>
        </div>
      </div>
    </>
  );
}

function SettingsPage({ user, motorPrefs, onMotorChange, saved, setMsg }) {
  const [f, setF] = useState({
    full_name: user.full_name || '',
    age: user.age ?? '',
    preferred_language: user.preferred_language || 'English',
    dominant_hand: user.dominant_hand || 'Right',
    writing_ability: user.writing_ability || '',
    writing_difficulty: user.writing_difficulty || '',
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setF({
      full_name: user.full_name || '',
      age: user.age ?? '',
      preferred_language: user.preferred_language || 'English',
      dominant_hand: user.dominant_hand || 'Right',
      writing_ability: user.writing_ability || '',
      writing_difficulty: user.writing_difficulty || '',
    });
  }, [
    user.id,
    user.full_name,
    user.age,
    user.preferred_language,
    user.dominant_hand,
    user.writing_ability,
    user.writing_difficulty,
  ]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      saved(
        await api('/profile', {
          method: 'PUT',
          body: JSON.stringify({
            ...f,
            full_name: f.full_name.trim(),
            age: f.age === '' ? null : Number(f.age),
          }),
        })
      );
    } catch (x) {
      setMsg(x.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Header
        eyebrow="YOUR ACCOUNT"
        title={
          <>
            Your space, <em>your way.</em>
          </>
        }
        desc="Update your practice preferences, personal details, and stroke comfort settings."
      />
      <form className="panel settings-card" onSubmit={submit}>
        <div className="settings-section">
          <div className="settings-heading">
            <div className="settings-icon">
              <UserRound size={18} />
            </div>
            <div>
              <h3>About you</h3>
              <p>These details stay in your private account.</p>
            </div>
          </div>
          <div className="settings-fields">
            <label>
              Full name
              <input
                value={f.full_name}
                onChange={(e) => setF({ ...f, full_name: e.target.value })}
                minLength={2}
                maxLength={120}
                required
              />
            </label>
            <label>
              <span>
                Age <span className="optional">optional</span>
              </span>
              <input
                type="number"
                min="1"
                max="120"
                step="1"
                value={f.age}
                onChange={(e) => setF({ ...f, age: e.target.value })}
              />
            </label>
            <label>
              Email address
              <input value={user.email || ''} disabled />
            </label>
            <label>
              Writing hand
              <select
                value={f.dominant_hand}
                onChange={(e) => setF({ ...f, dominant_hand: e.target.value })}
              >
                <option>Right</option>
                <option>Left</option>
              </select>
            </label>
          </div>
        </div>

        <div className="settings-section">
          <div className="settings-heading">
            <div className="settings-icon">
              <Languages size={18} />
            </div>
            <div>
              <h3>Practice preferences</h3>
              <p>Choose how you’d like your practice space to work.</p>
            </div>
          </div>
          <div className="settings-fields">
            <label>
              Preferred language
              <select
                value={f.preferred_language}
                onChange={(e) => setF({ ...f, preferred_language: e.target.value })}
              >
                <option>English</option>
                <option>Tamil</option>
                <option>Both</option>
              </select>
            </label>
            <label>
              <span>
                What feels difficult? <span className="optional">optional</span>
              </span>
              <input
                value={f.writing_difficulty}
                onChange={(e) => setF({ ...f, writing_difficulty: e.target.value })}
              />
            </label>
          </div>
        </div>

        <div className="settings-section">
          <div className="settings-heading">
            <div className="settings-icon">
              <Hand size={18} />
            </div>
            <div>
              <h3>Steady hand &amp; motor comfort</h3>
              <p>
                Expanded touch zones, erratic tap rejection, tremor-smoothed writing, and gentle
                scrolling.
              </p>
            </div>
          </div>
          <div className="settings-fields">
            <label className="consent">
              <input
                type="checkbox"
                checked={motorPrefs.steadyMode}
                onChange={(e) => onMotorChange({ steadyMode: e.target.checked })}
              />
              <span>
                Enable Steady mode (magnetic touch forgiveness, shaky-tap guard &amp; scroll buttons)
              </span>
            </label>
            <label>
              Canvas ink smoothing
              <select
                value={motorPrefs.strokeSmoothing}
                onChange={(e) => onMotorChange({ strokeSmoothing: e.target.value })}
              >
                <option value="steady">Steady (best for hand tremor)</option>
                <option value="gentle">Gentle smoothing</option>
                <option value="off">Off (raw strokes)</option>
              </select>
            </label>
          </div>
        </div>

        <div className="settings-footer">
          <span>
            <ShieldCheck size={16} /> Your handwriting samples are private
          </span>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? <LoaderCircle size={17} className="spin" /> : 'Save changes'}
            <Check size={17} />
          </button>
        </div>
      </form>
    </>
  );
}

function Therapist({ setMsg }) {
  const [clients, setClients] = useState([]);
  const [detail, setDetail] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api('/therapist/clients')
      .then(setClients)
      .catch((e) => setErr(e.message));
  }, []);

  async function open(id) {
    try {
      setDetail(await api('/therapist/clients/' + id));
    } catch (e) {
      setMsg(e.message);
    }
  }

  return (
    <>
      <Header
        eyebrow="FOR YOUR CARE TEAM"
        title={
          <>
            A view of the <em>shared journey.</em>
          </>
        }
        desc="Assigned therapist accounts can review shared samples and practice history here."
      />
      <div className="notice therapist-note">
        <ShieldCheck size={18} /> Only therapist accounts with an active assignment can view client
        samples. Access is checked by the server.
      </div>
      {err ? (
        <div className="panel history-empty">
          <Users size={24} />
          <h3>Care team view</h3>
          <p>{err}</p>
          <small>Sign in with an assigned therapist account to see your clients.</small>
        </div>
      ) : (
        <div className="panel clients-panel">
          <div className="mini-eyebrow">ASSIGNED CLIENTS</div>
          {clients.length ? (
            clients.map((c) => (
              <button
                type="button"
                className="client-row"
                key={c.id}
                onClick={() => open(c.id)}
              >
                <div className="avatar">{c.full_name[0]}</div>
                <div>
                  <b>{c.full_name}</b>
                  <small>
                    {c.preferred_language} · {c.sessions} practice sessions · {c.samples} samples
                  </small>
                </div>
                <ChevronRight size={18} />
              </button>
            ))
          ) : (
            <div className="chart-empty">
              <div className="empty-drawing">
                <Users size={22} />
              </div>
              <b>No assigned clients yet</b>
              <span>Client assignments are managed by your service administrator.</span>
            </div>
          )}
        </div>
      )}

      {detail && (
        <div className="modal-backdrop" onClick={() => setDetail(null)}>
          <div className="finish-modal detail-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              aria-label="Close"
              onClick={() => setDetail(null)}
            >
              ×
            </button>
            <div className="mini-eyebrow">ASSIGNED CLIENT · SHARED SAMPLES</div>
            <h2>Practice history</h2>
            <p>
              {detail.samples.length} samples · {detail.sessions.length} sessions
            </p>
            {detail.samples.slice(0, 4).map((s) => (
              <div className="recent-row" key={s.id}>
                <div className="sample-icon">
                  <PenLine size={16} />
                </div>
                <div>
                  <b>{s.prompt || 'Writing sample'}</b>
                  <small>
                    {s.language} · {fmt(s.created_at)}
                  </small>
                </div>
                <div className="recent-score">
                  {s.metrics?.smoothness ?? '—'}
                  <small>steady</small>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
