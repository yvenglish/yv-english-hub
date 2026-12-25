import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { taskReviewLoginDestination } from '../data/taskReviews';
import { Eye, EyeOff } from 'lucide-react';
import './Login.css';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const { login, resetPassword } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setError('');
      setMessage('');
      setLoading(true);
      await login(email, password);
      navigate(taskReviewLoginDestination(location.state?.from), { replace: true });
    } catch (err) {
      setError('Falha ao fazer login. Verifique suas credenciais.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!email) {
      setError('Por favor, digite seu e-mail no campo acima para recuperar a senha.');
      return;
    }
    try {
      setError('');
      setMessage('');
      setLoading(true);
      await resetPassword(email);
      setMessage('E-mail de recuperação enviado! Verifique sua caixa de entrada.');
    } catch (err) {
      setError('Falha ao redefinir a senha. Verifique se o e-mail está correto.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <main className="login-shell">
        <div className="brand">
          <img src="/logo.png" alt="YV Language Club" className="logo" style={{ marginBottom: 15 }} />
          <p>Language Academy & Method</p>
        </div>
        
        <section className="login-card">
          <div className="login-content">
            <p className="eyebrow">Student Access</p>
            <h1>Welcome<br/><em>Student ✦</em></h1>
            <p className="subtitle">Digite suas credenciais para acessar seus materiais, exercícios e flashcards.</p>
            
            <form onSubmit={handleSubmit}>
              <div className="field">
                <label>E-mail</label>
                <input 
                  type="email" 
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Digite seu e-mail" 
                  required 
                />
              </div>
              <div className="field">
                <label>Senha</label>
                <div className="password-input-wrapper">
                  <input 
                    type={showPassword ? "text" : "password"} 
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Digite sua senha" 
                  />
                  <button 
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Alternar visibilidade da senha"
                  >
                    {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
              </div>
              
              <button disabled={loading} type="submit">
                {loading ? 'Aguarde...' : 'Entrar'}
              </button>
              
              <button 
                type="button"
                onClick={handleResetPassword}
                disabled={loading}
                style={{ width: '100%', background: 'transparent', border: 'none', color: 'var(--muted)', marginTop: 15, cursor: 'pointer', fontSize: '0.85rem', textDecoration: 'underline' }}
              >
                Esqueci minha senha
              </button>
              
              {error && <p className="error">{error}</p>}
              {message && <p style={{ marginTop: 14, padding: '12px 14px', borderRadius: 16, background: 'rgba(138, 124, 255, 0.12)', border: '1px solid rgba(138, 124, 255, 0.32)', color: 'var(--muted)', fontSize: '0.9rem' }}>{message}</p>}
            </form>
          </div>
        </section>
        <p className="footer-note">YV Language Club · from understanding to speaking</p>
      </main>
    </div>
  );
}
