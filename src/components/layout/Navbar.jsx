import { useState, useEffect, useRef } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { db } from '../../config/firebase';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { COURSES } from '../../data/courses';
import { FEATURES } from '../../data/features';
import { STREAK_GOALS } from '../../data/srs';
import { UI_TEXTS } from '../../data/uiTexts';
import { getEpisodes, preloadLibrary } from '../../services/libraryCache';
import LevelPill from '../xp/LevelPill';

export default function Navbar() {
  const { currentUser, userData, logout, setStreakGoal, userCourses, activeCourse, setActiveCourse } = useAuth();
  const h = UI_TEXTS[activeCourse];
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [showMenu, setShowMenu] = useState(false);
  const [showStreakModal, setShowStreakModal] = useState(false);
  const streakGoal = userData?.streakGoal || 3;

  // Seletor de curso (EN/ES) dentro dos menus: só para quem faz mais de um idioma
  const courseSwitch = (dark) => userCourses.length > 1 && (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: dark ? '4px 0' : '8px 15px' }}>
      <span style={{ color: dark ? '#fff' : 'var(--text)', fontSize: dark ? '1.1rem' : '0.95rem', fontWeight: 500 }}>{h.navCourse}</span>
      <div style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 99, background: dark ? 'rgba(255,255,255,0.06)' : 'var(--bg)', border: dark ? '1px solid rgba(255,255,255,0.12)' : '1px solid var(--line)' }}>
        {userCourses.map(c => (
          <button
            key={c}
            onClick={() => { setActiveCourse(c); setShowMenu(false); }}
            title={COURSES[c].label}
            style={{ padding: '6px 12px', borderRadius: 99, border: 'none', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 800, background: activeCourse === c ? 'var(--amber)' : 'transparent', color: activeCourse === c ? '#fff' : dark ? '#fff' : 'var(--text)' }}
          >
            {COURSES[c].short}
          </button>
        ))}
      </div>
    </div>
  );
  const streakProgress = Math.min(((userData?.currentStreak || 0) / streakGoal) * 100, 100);

  // Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isLibraryHovered, setIsLibraryHovered] = useState(false);
  const [searchData, setSearchData] = useState(null);
  const searchRef = useRef(null);
  const mobileSearchRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target) &&
          mobileSearchRef.current && !mobileSearchRef.current.contains(e.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchFocus = async () => {
    setIsDropdownOpen(true);
    if (searchData?.course !== activeCourse) {
      try {
        const [weeksSnap, libSnap] = await Promise.all([
          getDocs(query(collection(db, 'weeks'), where('studentId', '==', currentUser?.uid || ''))),
          getEpisodes(activeCourse)
        ]);
        const weeks = weeksSnap.docs.map(d => ({ id: d.id, ...d.data(), searchType: 'week' }));
        const libs = libSnap.map(ep => ({ ...ep, searchType: 'library' }));
        setSearchData({ course: activeCourse, items: [...weeks, ...libs] });
      } catch (err) {
        console.error('Error fetching search data:', err);
      }
    }
  };

  const getFilteredResults = () => {
    if (searchData?.course !== activeCourse || !searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    return searchData.items.filter(item => {
      if ((item.course || 'en') !== activeCourse) return false;
      const titleMatch = (item.title || '').toLowerCase().includes(q);
      const descMatch = (item.description || item.level || '').toLowerCase().includes(q);
      return titleMatch || descMatch;
    }).slice(0, 8); // max 8 results
  };

  const handleResultClick = (item) => {
    setIsDropdownOpen(false);
    setSearchQuery('');
    if (item.searchType === 'week') {
      navigate('/', { state: { openWeekId: item.id, _t: Date.now() } });
    } else {
      // Fallback para qualquer outro tipo (que será a biblioteca)
      navigate('/library', { state: { openEpisodeId: item.id, _t: Date.now() } });
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const initial = userData?.name ? userData.name.charAt(0).toUpperCase() : 'A';
  const planName = userData?.plan || 'Foundation';

  // Helper to check if Semanas is active (if we are on home but specifically scrolled to Semanas, or just map it to /)
  const isInicio = location.pathname === '/';
  
  return (
    <nav className="navbar">
      {/* Esquerda: Logo e Links */}
      <div className="nav-left">
        <img src="/logo.png" alt="YV Language Club" style={{ height: 40, cursor: 'pointer', transform: 'scale(1.8)', transformOrigin: 'left center', marginLeft: '10px' }} onClick={() => navigate('/')} />
        
        <div className="nav-links">
          <NavLink 
            to="/"
            style={({ isActive }) => ({
              textDecoration: 'none',
              color: isActive ? 'var(--amber)' : '#ffffff',
              fontWeight: 500,
              fontSize: '1rem',
              display: 'flex',
              alignItems: 'center',
              position: 'relative',
              height: '100%',
              whiteSpace: 'nowrap'
            })}
          >
            {({ isActive }) => (
              <>
                {h.navHome}
                {isActive && (
                  <span style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 3, background: 'var(--amber)', borderRadius: '3px 3px 0 0' }} />
                )}
              </>
            )}
          </NavLink>

          <a 
            href="/history"
            onClick={(e) => {
              e.preventDefault();
              navigate('/history');
            }}
            style={{
              textDecoration: 'none',
              color: location.pathname === '/history' ? 'var(--amber)' : '#ffffff',
              fontWeight: 500,
              fontSize: '1rem',
              display: 'flex',
              alignItems: 'center',
              height: '100%',
              whiteSpace: 'nowrap',
              opacity: location.pathname === '/history' ? 1 : 0.8
            }}
            onMouseEnter={e => e.currentTarget.style.opacity = 1}
            onMouseLeave={e => e.currentTarget.style.opacity = 0.8}
          >
            {h.navHistory}
          </a>

          <NavLink 
            to="/flashcards"
            style={({ isActive }) => ({
              textDecoration: 'none',
              color: isActive ? 'var(--amber)' : '#ffffff',
              fontWeight: 500,
              fontSize: '1rem',
              display: 'flex',
              alignItems: 'center',
              position: 'relative',
              height: '100%',
              whiteSpace: 'nowrap'
            })}
          >
            {({ isActive }) => (
              <>
                {h.navGames}
                {isActive && (
                  <span style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 3, background: 'var(--amber)', borderRadius: '3px 3px 0 0' }} />
                )}
              </>
            )}
          </NavLink>

          <div 
            style={{ position: 'relative', height: '100%', display: 'flex', alignItems: 'center' }}
            onMouseEnter={() => setIsLibraryHovered(true)}
            onMouseLeave={() => setIsLibraryHovered(false)}
          >
            <div
              style={{
                textDecoration: 'none',
                color: (location.pathname === '/library' || location.pathname === '/voice-lab') ? 'var(--amber)' : '#ffffff',
                fontWeight: 500,
                fontSize: '1rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                position: 'relative',
                height: '100%',
                whiteSpace: 'nowrap',
                cursor: 'pointer'
              }}
              onClick={() => navigate('/library')}
              onMouseEnter={() => preloadLibrary(activeCourse)}
            >
              {h.navLibrary} ▾
              {(location.pathname === '/library' || location.pathname === '/voice-lab') && (
                <span style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 3, background: 'var(--amber)', borderRadius: '3px 3px 0 0' }} />
              )}
            </div>
            
            {isLibraryHovered && (
              <div style={{
                position: 'absolute',
                top: '100%',
                left: '50%',
                transform: 'translateX(-50%)',
                background: 'var(--hero-c)',
                border: '1px solid rgba(255,255,255,0.15)',
                borderRadius: 16,
                boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
                padding: '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
                zIndex: 100,
                minWidth: '160px',
                marginTop: '-5px'
              }}>
                <NavLink to="/library" style={{ textDecoration: 'none' }} onClick={() => setIsLibraryHovered(false)}>
                  <div style={{ padding: '10px 16px', color: '#fff', borderRadius: 8, background: location.pathname === '/library' ? 'rgba(255,255,255,0.1)' : 'transparent', transition: '0.2s', cursor: 'pointer', fontWeight: 500 }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'} onMouseLeave={e => e.currentTarget.style.background = location.pathname === '/library' ? 'rgba(255,255,255,0.1)' : 'transparent'}>
                    Input Library
                  </div>
                </NavLink>
                {FEATURES.voiceLab && (
                  <NavLink to="/voice-lab" style={{ textDecoration: 'none' }} onClick={() => setIsLibraryHovered(false)}>
                    <div style={{ padding: '10px 16px', color: '#fff', borderRadius: 8, background: location.pathname === '/voice-lab' ? 'rgba(255,255,255,0.1)' : 'transparent', transition: '0.2s', cursor: 'pointer', fontWeight: 500, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.1)'} onMouseLeave={e => e.currentTarget.style.background = location.pathname === '/voice-lab' ? 'rgba(255,255,255,0.1)' : 'transparent'}>
                      Voice Lab
                      <span style={{ fontSize: '0.65rem', background: 'var(--plum)', padding: '2px 6px', borderRadius: 8, fontWeight: 'bold' }}>NOVO</span>
                    </div>
                  </NavLink>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Direita: Busca e Perfil */}
      <div className="nav-actions-container">
        
        {/* Barra de Busca Funcional */}
        <div className="hide-on-mobile" style={{ position: 'relative' }} ref={searchRef}>
          <span style={{ position: 'absolute', left: 15, top: '50%', transform: 'translateY(-50%)', color: 'rgba(255,255,255,0.4)' }}>🔍</span>
          <input 
            type="text" 
            placeholder={h.searchPlaceholder} 
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setIsDropdownOpen(true); }}
            onFocus={handleSearchFocus}
            className="search-input"
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: 40,
              padding: '10px 15px 10px 42px',
              color: '#fff',
              fontSize: '0.9rem',
              width: 240,
              outline: 'none',
              transition: 'all 0.2s',
            }}
            onFocusCapture={e => e.target.style.background = 'rgba(255,255,255,0.1)'}
          />
          
          {isDropdownOpen && searchQuery.trim() && (
            <div style={{
              position: 'absolute',
              top: 'calc(100% + 10px)',
              left: 0,
              right: 0,
              background: 'var(--hero-c)',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: 16,
              boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
              overflow: 'hidden',
              zIndex: 100
            }}>
              {getFilteredResults().length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {getFilteredResults().map(item => (
                    <div 
                      key={item.id} 
                      onClick={(e) => handleResultClick(item)}
                      style={{ padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.05)', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 4 }}
                      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <strong style={{ fontSize: '0.9rem', color: '#fff' }}>{item.title}</strong>
                        <span style={{ fontSize: '0.65rem', background: item.searchType === 'week' ? 'rgba(200, 136, 58, 0.2)' : 'rgba(138, 124, 255, 0.2)', color: item.searchType === 'week' ? 'var(--amber)' : 'var(--purple)', padding: '2px 8px', borderRadius: 99, textTransform: 'uppercase', fontWeight: 800 }}>
                          {item.searchType === 'week' ? h.searchWeek : h.searchLibrary}
                        </span>
                      </div>
                      <span style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.6)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.description || item.level}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ padding: '20px', textAlign: 'center', color: 'rgba(255,255,255,0.5)', fontSize: '0.9rem' }}>
                  {h.noResults}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Nível (XP) */}
        <LevelPill />

        {/* Círculo de Progresso */}
        <div onClick={() => setShowStreakModal(true)} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(255,255,255,0.05)', padding: '6px 16px 6px 6px', borderRadius: 99, border: '1px solid rgba(200, 136, 58, 0.3)', cursor: 'pointer', transition: '0.2s' }} className="hover-scale streak-pill-container">
          <div className="streak-pill-svg-wrap" style={{ position: 'relative', width: 40, height: 40, display: 'grid', placeItems: 'center' }}>
            <svg viewBox="0 0 36 36" style={{ width: 40, height: 40, transform: 'rotate(-90deg)' }}>
              <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="3" />
              <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="var(--amber)" strokeWidth="3" strokeDasharray={`${streakProgress}, 100`} />
            </svg>
            <span style={{ position: 'absolute', fontSize: '1rem' }}>🔥</span>
          </div>
          <div className="streak-pill-text" style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', fontWeight: 800 }}>Streak</span>
            <span style={{ fontSize: '0.85rem', color: '#fff', fontWeight: 'bold' }}>{userData?.currentStreak || 0} dias</span>
          </div>
        </div>

        {/* Dropdown de Usuário */}
        <div style={{ position: 'relative' }} className="hide-on-mobile">
          <div 
            onClick={() => setShowMenu(!showMenu)}
            style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', padding: '6px 12px', borderRadius: 99, transition: '0.2s', background: showMenu ? 'rgba(255,255,255,0.1)' : 'transparent' }}
          >
            <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--amber)', color: '#0d071a', display: 'grid', placeItems: 'center', fontWeight: 'bold', fontSize: '1.2rem' }}>
              {initial}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ color: '#fff', fontWeight: 500 }}>{userData?.name || 'Aluno'}</span>
              <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.8rem' }}>▼</span>
            </div>
          </div>

          {showMenu && (
            <div style={{
              position: 'absolute',
              top: '110%',
              right: 0,
              background: 'var(--paper)',
              border: '1px solid var(--line)',
              borderRadius: 16,
              padding: '10px 0',
              minWidth: 200,
              boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
              zIndex: 1001,
              animation: 'fadeIn 0.2s'
            }}>
              {courseSwitch(false)}
              {userCourses.length > 1 && <div style={{ height: 1, background: 'var(--line)', margin: '5px 0' }} />}
              <button 
                  onClick={() => {
                    navigate('/account');
                    setShowMenu(false);
                  }} 
                  style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'transparent', border: 'none', color: 'var(--text)', padding: '8px 15px', width: '100%', textAlign: 'left', cursor: 'pointer', fontSize: '0.9rem' }}
                >👤 {h.navAccount}
              </button>
              <button onClick={() => { navigate('/viagem'); setShowMenu(false); }} style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'transparent', border: 'none', color: 'var(--text)', padding: '8px 15px', width: '100%', textAlign: 'left', cursor: 'pointer', fontSize: '0.9rem' }}>✈️ {h.jrKicker}</button>
              <button 
                  onClick={() => {
                    navigate('/glossary');
                    setShowMenu(false);
                  }} 
                  style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'transparent', border: 'none', color: 'var(--text)', padding: '8px 15px', width: '100%', textAlign: 'left', cursor: 'pointer', fontSize: '0.9rem' }}
                >📖 {h.navGlossary}
              </button>
              <button onClick={toggleTheme} style={{ width: '100%', padding: '12px 20px', background: 'transparent', border: 'none', color: 'var(--text)', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.95rem' }}>
                {theme === 'dark' ? h.lightMode : h.darkMode}
              </button>
              <div style={{ height: 1, background: 'var(--line)', margin: '5px 0' }} />
              <button onClick={handleLogout} style={{ width: '100%', padding: '12px 20px', background: 'transparent', border: 'none', color: '#ff4d4d', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.95rem', fontWeight: 'bold' }}>
                🚪 Sair
              </button>
            </div>
          )}
        </div>

        <button className="hamburger" onClick={() => { if (!showMenu) preloadLibrary(activeCourse); setShowMenu(!showMenu); }}>
          ☰
        </button>
      </div>

      {/* Mobile Menu */}
      <div className={`mobile-menu ${showMenu ? 'open' : ''}`}>
        <NavLink to="/" onClick={() => setShowMenu(false)}>{h.navHome}</NavLink>
        <NavLink to="/viagem" onClick={() => setShowMenu(false)}>{h.navJourney}</NavLink>
        <NavLink to="/history" onClick={() => setShowMenu(false)}>{h.navHistory}</NavLink>
        <NavLink to="/flashcards" onClick={() => setShowMenu(false)}>{h.navGames}</NavLink>
        <NavLink to="/library" onClick={() => setShowMenu(false)}>{h.navLibraryMenu}</NavLink>
        {FEATURES.voiceLab && <NavLink to="/voice-lab" onClick={() => setShowMenu(false)}>Voice Lab</NavLink>}
        <NavLink to="/glossary" onClick={() => setShowMenu(false)}>{h.navGlossary}</NavLink>
        
        {/* Mobile Search Bar */}
        <div style={{ position: 'relative', margin: '15px 20px' }} ref={mobileSearchRef}>
          <span style={{ position: 'absolute', left: 15, top: '50%', transform: 'translateY(-50%)', color: 'rgba(255,255,255,0.4)' }}>🔍</span>
          <input 
            type="text" 
            placeholder={h.searchPlaceholder} 
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setIsDropdownOpen(true); }}
            onFocus={handleSearchFocus}
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: 40,
              padding: '12px 15px 12px 42px',
              color: '#fff',
              fontSize: '1rem',
              width: '100%',
              outline: 'none',
              boxSizing: 'border-box'
            }}
          />
          {isDropdownOpen && searchQuery.trim() && (
            <div style={{
              position: 'absolute',
              top: 'calc(100% + 10px)',
              left: 0,
              right: 0,
              background: 'var(--hero-c)',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: 16,
              boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
              overflow: 'hidden',
              zIndex: 100
            }}>
              {getFilteredResults().length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 300, overflowY: 'auto' }}>
                  {getFilteredResults().map(item => (
                    <div 
                      key={item.id} 
                      onClick={() => handleResultClick(item)}
                      style={{ padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.05)', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 4 }}
                    >
                      <strong style={{ fontSize: '0.9rem', color: '#fff' }}>{item.title}</strong>
                      <span style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.6)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.description || item.level}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ padding: '20px', textAlign: 'center', color: 'rgba(255,255,255,0.5)', fontSize: '0.9rem' }}>
                  {h.noResults}
                </div>
              )}
            </div>
          )}
        </div>

        <div style={{ height: 1, background: 'rgba(255,255,255,0.1)', margin: '10px 0' }} />
        {courseSwitch(true)}
        <button onClick={() => { navigate('/account'); setShowMenu(false); }} style={{ background: 'transparent', color: '#fff', border: 'none', textAlign: 'left', fontSize: '1.1rem', fontWeight: 500 }}>{h.navAccount}</button>
        <button onClick={() => { toggleTheme(); setShowMenu(false); }} style={{ background: 'transparent', color: '#fff', border: 'none', textAlign: 'left', fontSize: '1.1rem', fontWeight: 500 }}>{(theme === 'dark' ? h.lightMode : h.darkMode).replace(/^\S+\s/, '')}</button>
        <button onClick={() => { handleLogout(); setShowMenu(false); }} style={{ background: 'transparent', color: 'var(--amber)', border: 'none', textAlign: 'left', fontSize: '1.1rem', fontWeight: 500 }}>{h.navLogout}</button>
      </div>

      {/* Streak Modal */}
      {showStreakModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(20, 10, 20, 0.85)', backdropFilter: 'blur(12px)', zIndex: 2000, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <div style={{ background: 'var(--paper)', width: '100%', maxWidth: 400, borderRadius: 28, overflow: 'hidden', position: 'relative', border: '1px solid var(--amber)', textAlign: 'center', padding: '40px 30px', boxShadow: '0 20px 60px rgba(200, 136, 58, 0.2)' }}>
            <button onClick={() => setShowStreakModal(false)} style={{ position: 'absolute', top: 15, right: 15, background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.5)', fontSize: '1.2rem', cursor: 'pointer' }}>✕</button>
            <span style={{ fontSize: '3.5rem', display: 'block', margin: '0 auto 10px' }}>🔥</span>
            <h2 style={{ fontFamily: '"Playfair Display", serif', fontSize: '2rem', color: 'var(--amber)', marginBottom: 6, lineHeight: 1.1 }}>{h.streakGoalTitle}</h2>
            <p style={{ color: 'var(--text)', fontWeight: 800, margin: '0 0 12px' }}>{h.streakGoalCurrent(streakGoal)}</p>
            {/* Progresso até a meta atual */}
            <div style={{ height: 10, borderRadius: 99, background: 'rgba(255,255,255,0.1)', overflow: 'hidden', marginBottom: 6 }}>
              <div style={{ width: `${streakProgress}%`, height: '100%', background: 'linear-gradient(90deg, #FF8A3D, var(--amber))', borderRadius: 99 }} />
            </div>
            <p style={{ color: 'var(--muted)', fontSize: '0.85rem', margin: '0 0 18px' }}>
              {h.streakGoalProgress(Math.min(userData?.currentStreak || 0, streakGoal), streakGoal)}
              {userData?.goalsCompleted > 0 && <> · 🎯 {h.streakGoalDone(userData.goalsCompleted)}</>}
            </p>
            <p style={{ color: 'var(--muted)', fontSize: '0.9rem', marginBottom: 18 }}>{h.streakGoalText}</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {STREAK_GOALS.slice(0, 6).map(days => (
                <button
                  key={days}
                  onClick={() => { setStreakGoal(days); setShowStreakModal(false); }}
                  style={{ padding: '12px 6px', background: streakGoal === days ? 'rgba(200, 136, 58, 0.2)' : 'rgba(255,255,255,0.05)', color: streakGoal === days ? 'var(--amber)' : 'var(--text)', border: `1px solid ${streakGoal === days ? 'var(--amber)' : 'rgba(255,255,255,0.1)'}`, borderRadius: 12, fontWeight: 'bold', cursor: 'pointer' }}
                >
                  {h.streakGoalOption(days)}
                  {streakGoal === days && <span style={{ display: 'block', fontSize: '0.65rem', textTransform: 'uppercase', opacity: 0.8 }}>{h.streakGoalCurrentTag}</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}
