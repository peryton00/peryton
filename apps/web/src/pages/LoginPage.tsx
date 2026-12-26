import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeSlash, LockKey, SignIn } from '@phosphor-icons/react';
import { BrandLockup } from '../components/BrandLockup';
import { ApiRequestError, authApi } from '../lib/api';
import { notify } from '../components/DynamicIsland';
import type { User } from '../lib/types';
import styles from './LoginPage.module.scss';

interface LoginPageProps {
  onSuccess: (user: User) => void;
  portalOnly?: boolean;
}

export function LoginPage({ onSuccess, portalOnly = false }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await authApi.login(email.trim(), password);
      if (portalOnly && user.role !== 'CLIENT') {
        await authApi.logout().catch(() => undefined);
        notify.error('Client Portal Only', 'Admin accounts cannot sign in to the Client Portal.');
        setError('Client Portal is restricted to client accounts.');
        return;
      }
      onSuccess(user);
      navigate(user.role === 'CLIENT' ? '/portal' : '/');
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setError(`${err.message} (Ref: ${err.requestId})`);
      } else {
        setError('Unable to reach Peryton API. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.card}>
        <BrandLockup
          layout="vertical"
          subtitle={portalOnly ? 'CLIENT PORTAL' : 'FROM IDEA TO ALGORITHM'}
        />

        {error && <div className={styles.error}>{error}</div>}

        <form onSubmit={handleSubmit} className={styles.form}>
          <label className={styles.field}>
            <span>Email</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
            />
          </label>

          <label className={styles.field}>
            <span>Password</span>
            <div className={styles.passwordWrap}>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
              />
              <button
                type="button"
                className={styles.eyeBtn}
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeSlash size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>

          <button type="submit" className={styles.submitBtn} disabled={submitting}>
            <SignIn size={18} />
            <span>{submitting ? 'Authenticating...' : 'Sign In'}</span>
          </button>
        </form>

        <div className={styles.footer}>
          <span className={styles.secNote}>
            <LockKey size={14} />
            Argon2id + HttpOnly Session
          </span>
          <div className={styles.links}>
            <Link to="/terms">Terms</Link>
            <span>·</span>
            <Link to="/privacy">Privacy</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
