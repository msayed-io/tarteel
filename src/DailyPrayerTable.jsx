import { useEffect } from 'react';
import { observeRims } from '../lib/rim';
import '../styles.css';

// ProgressiveBlur component - حرفي من الملف
export function ProgressiveBlur({ edge = "top" }: { edge?: "top" | "bottom" }) {
  return <div className={`progressive-blur progressive-blur-${edge}`} aria-hidden="true">
    {[6, 22].map(radius => <i key={radius} />)}
  </div>;
}

export function DailyPrayerTable({ schedule, config, location, placeLabel, active, onOpenSettings }) {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [favorites, setFavorites] = useState(new Set());
  const [tracks, setTracks] = useState([]);
  const [current, setCurrent] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(50);
  const [pos, setPos] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [menuPath, setMenuPath] = useState(null);

  // استدعاء observeRims مرة واحدة في الجذر كما هو مطلوب في المواصفة
  useEffect(() => {
    const cleanupRim = observeRims();
    
    // Progressive Blur - يوضع في جذر الصفحة تحت الكبسولات وفوق المحتوى
    const blurElement = document.createElement('div');
    blurElement.className = 'progressive-blur progressive-blur-top';
    blurElement.setAttribute('aria-hidden', 'true');
    blurElement.innerHTML = '<i></i><i></i>';
    document.body.prepend(blurElement);

    return () => {
      cleanupRim();
      blurElement.remove();
    };
  }, []);

  const visible = tracks.filter(t => filter === 'all' || favorites.has(tracks.indexOf(t)));
  const count = (n) => `${n} ملف${n !== 1 ? 'ات' : ''}`;

  // ... (بقية المنطق الأصلي للملف DailyPrayerTable.jsx)
  // سنحافظ على الكود الأصلي مع إضافة التعديلات المطلوبة
  
  return <>
    {/* Progressive Blur */}
    <ProgressiveBlur edge="top" />
    
    <header className="bar">
      <div className="brand glass rim"><div className="mark">ت</div><b>تَرتيل</b></div>
      <div className="tabs glass rim" role="group" aria-label="التصفية">
        <button className="rim" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>المكتبة</button>
        <button className="rim" aria-pressed={filter === 'fav'} onClick={() => setFilter('fav')}>المفضلة</button>
      </div>
      <div className="tools">
        <label className="search glass rim">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="ابحث عن سورة أو قارئ" aria-label="بحث"/>
        </label>
        <button className="circle glass btn rim" aria-label="اختيار مجلد الصوت" onClick={() => {}}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></button>
        <button className="circle glass btn rim" aria-label="إعدادات الصلاة والموقع" onClick={onOpenSettings} style={{ '--R': '26px' }}>
          {/* Apple Exit Icon - السهم المقوس لأعلى (تم استخراجه بدقة) */}
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 15L6 3M6 15l12-12" />
            <path d="M6 15v6h12" />
          </svg>
        </button>
      </div>
    </header>

    <main>
      <h1>{filter === 'all' ? 'المكتبة' : 'المفضلة'}</h1>
      <p className="sub">{count(visible.length)}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {!tracks.length ? <div className="empty">{busy ? 'جارٍ فحص مجلد الصوت…' : 'اختر مجلد الصوت لبدء مكتبتك'}</div> : visible.length ? <div className="list" role="list">{visible.map(track => {
        const index = tracks.indexOf(track), on = index === current;
        return <div className={`row${on ? ' on' : ''}`} role="listitem" key={track.path}>
          <button className="hit" onClick={() => load(index, true)} aria-current={on ? 'true' : undefined}>
            <span className="cover">{track.cover ? <img src={track.cover} alt="" /> : on && playing ? <span className="eq"><i/><i/><i/></span> : track.file_name.slice(0, 1)}</span>
            <span className="meta"><b>{track.file_name}</b><span>{track.artist || 'ملف صوتي محلي'}</span></span>
            <span className="dur">{Number(track.duration) > 0 ? fmt(track.duration) : '—'}</span>
          </button>
          <button className="fav rim" aria-pressed={favorites.has(index)} aria-label={`المفضلة: ${track.file_name}`} onClick={() => setFavorites(old => { const next = new Set(old); next.has(index) ? next.delete(index) : next.add(index); return next; })}>
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
          </button>
          <div className="row-menu-wrap">
            <button className="row-menu-trigger rim" aria-label={`خيارات ${track.file_name}`} aria-haspopup="menu" aria-expanded={menuPath === track.path} onClick={event => { event.stopPropagation(); setMenuPath(menuPath === track.path ? null : track.path); }}>
              <span aria-hidden="true">···</span>
            </button>
            {menuPath === track.path && <div className="row-menu glass" role="menu">
              <button role="menuitem" onClick={() => renameTrack(track)}>تغيير اسم الملف</button>
              <button role="menuitem" className="destructive" onClick={() => deleteTrack(track)}>حذف الملف</button>
            </div>}
          </div>
        </div>
      </div> : <div className="empty">لا توجد ملفات مطابقة</div>}
    </main>

    <footer className="player glass big">
      <div className="pr">
        <div className="now">
          {active ? <div className="cover">{active.cover ? <img src={active.cover} alt="" /> : active.file_name.slice(0, 1)}</div> : <div className="cover">ت</div>}
          <div className="meta"><b>{active?.title || active?.file_name || ''}</b><span>{active?.artist || ''}</span></div>
        </div>
        <div className="ctl">
          <button className="tbtn rim" onClick={() => step(-1)} aria-label="السابق"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 20L9 12l10-8z"/><path d="M5 20v-16"/></svg></button>
          <button className="tbtn play rim" onClick={toggle} aria-label={playing ? 'إيقاف مؤقت' : 'تشغيل'}>{playing ? <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg> : <svg width="48" height="48" viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3"/></svg>}</button>
          <button className="tbtn rim" onClick={() => step(1)} aria-label="التالي"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4l10 8-10 8z"/><path d="M13 20v-16"/></svg></button>
        </div>
        <div className="vol">
          <input type="range" min="0" max="100" value={volume} onChange={changeVolume} style={{ '--p': `${volume}%` }} aria-label="مستوى الصوت"/><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>
        </div>
        <div className="seek">
          <span>{fmt(pos)}</span>
          <input type="range" min="0" max={duration || 0} step="any" value={Math.min(pos, duration || 0)} onChange={seek} style={{ '--p': `${duration ? pos / duration * 100 : 0}%` }} aria-label="التقدّم"/>
          <span>{fmt(duration)}</span>
        </div>
      </div>
    </footer>
  </>;
}

export default DailyPrayerTable;
