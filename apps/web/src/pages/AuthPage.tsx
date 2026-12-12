import { useState, type FormEvent } from 'react';
import { ArrowRight, CalendarDays, Eye, EyeOff, Ticket } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { RequestError } from '../lib/api';

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const isRegister = mode === 'register';

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setPending(true);
    try {
      if (isRegister) await register(name, email, password);
      else await login(email, password);
      navigate('/events', { replace: true });
    } catch (caught) {
      setError(caught instanceof RequestError ? caught.message : 'We could not connect. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return <main className="auth-layout">
    <section className="auth-art" aria-label="Welcome to EVC">
      <Link to="/login" className="brand brand-light"><img className="brand-mark" src="/brand-mark.svg" alt="" /><span><strong>EVC</strong><small>event counter</small></span></Link>
      <div className="auth-art-copy">
        <div className="eyebrow light"><span className="eyebrow-dot" /> YOUR NEXT STORY STARTS HERE</div>
        <h1>Be there<br />when it <em>happens.</em></h1>
        <p>Discover brilliant events, save your seat, and make room for the moments you’ll talk about forever.</p>
        <div className="auth-art-tags"><span><CalendarDays size={16} /> Curated events</span><span><Ticket size={16} /> Easy booking</span></div>
      </div>
      <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" /><div className="art-star star-one">✳</div><div className="art-star star-two">✦</div>
      <div className="auth-art-bottom">GOOD TIMES ARE CALLING <ArrowRight size={16} /></div>
    </section>
    <section className="auth-panel">
      <div className="auth-card">
        <span className="auth-kicker">WELCOME TO EVC <span>✳</span></span>
        <h2>{isRegister ? 'Make it memorable.' : 'Welcome back.'}</h2>
        <p className="auth-subtitle">{isRegister ? 'Create your account and find your next favorite memory.' : 'Sign in and pick up where the good times left off.'}</p>
        {error && <div className="alert-error" role="alert">{error}</div>}
        <form onSubmit={submit} className="auth-form">
          {isRegister && <label>Full name<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required maxLength={100} placeholder="Your name" /></label>}
          <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required placeholder="you@example.com" /></label>
          <label>Password<div className="password-wrap"><input type={visible ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={isRegister ? 'new-password' : 'current-password'} minLength={isRegister ? 8 : undefined} required placeholder={isRegister ? 'At least 8 characters' : 'Your password'} /><button type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
          <button className="button primary auth-submit" type="submit" disabled={pending}>{pending ? 'Just a moment…' : isRegister ? 'Create account' : 'Sign in'} <ArrowRight size={18} /></button>
        </form>
        <p className="auth-switch">{isRegister ? 'Already have an account?' : 'New around here?'} <Link to={isRegister ? '/login' : '/register'}>{isRegister ? 'Sign in' : 'Create an account'}</Link></p>
      </div>
    </section>
  </main>;
}
