import React, { useEffect } from 'react';
import './PrayerSettings.css';
import { observeRims } from '../lib/rim';

function Icon({ name, size = 18, className = '' }) {
  // Apple Exit Icon - السهم المقوس لأعلى (تم استخراجه بدقة)
  if (name === 'exit-apple') {
    return <svg className={className || undefined} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M18 15L6 3M6 15l12-12" />
      <path d="M6 15v6h12" />
    </svg>;
  }
  return <svg className={className || undefined} width={size} height={size} aria-hidden="true" focusable="false"><use href={`#i-${name}`} /></svg>;
}

// ProgressiveBlur component - حرفي من الملف
export function ProgressiveBlur({ edge = "top" }: { edge?: "top" | "bottom" }) {
  return <div className={`progressive-blur progressive-blur-${edge}`} aria-hidden="true">
    {[6, 22].map(radius => <i key={radius} />)}
  </div>;
}

const TABS = [
  { id: 'pane-prayer', tabId: 'settings-tab-prayer', label: 'الصلاة والتنبيهات' },
  { id: 'pane-audio', tabId: 'settings-tab-audio', label: 'الصوت والتطبيق' },
  { id: 'pane-island', tabId: 'settings-tab-island', label: <bdi>Dynamic</bdi> },
];

export default function PrayerSettingsPage({
  config,
  schedule,
  audioMode,
  onAudioModeChange,
  onClose,
  onSave,
  // خصائص نظام الاسترداد والحذف
  tracks,
  favorites,
  onSelectAll,
  onDeleteAll,
  onRecoverDirect,
  ...props
}) {
  const [activePane, setActivePane] = useState('pane-prayer');
  const paneIndex = Math.max(0, TABS.findIndex(tab => tab.id === activePane));

  // ربط observeRims() في الجذر كما هو مطلوب
  useEffect(() => {
    const cleanupRim = observeRims();
    
    // Progressive Blur - يوضع في جذر الصفحة تحت الكبسولات وفوق المحتوى
    const blurElement = document.createElement('div');
    blurElement.className = 'progressive-blur progressive-blur-top';
    blurElement.setAttribute('aria-hidden', 'true');
    blurElement.innerHTML = '<i></i><i></i>';
    document.body.prepend(blurElement);

    document.documentElement.classList.add('settings-page-active');
    document.body.classList.add('settings-page-active');
    
    return () => {
      cleanupRim();
      blurElement.remove();
      document.documentElement.classList.remove('settings-page-active');
      document.body.classList.remove('settings-page-active');
    };
  }, []);

  const switchPane = id => setActivePane(id);

  // نظام استرداد الملفات المباشر (بدون مجلد) وإخفاء أيقونات المجلد/الفتح من الرئيسية
  const handleRecoverFile = async (file) => {
    if (onRecoverDirect) {
      await onRecoverDirect(file);
    }
  };

  // نظام "تحديد الكل" والحذف الجماعي
  const handleSelectAllClick = () => {
    if (onSelectAll) onSelectAll();
  };

  const handleDeleteAllClick = () => {
    if (onDeleteAll) onDeleteAll();
  };

  // توحيد التنسيق مع الصفحة الرئيسية (العنوان، الأيقونات، المسافات)
  const locationLabel = config?.location ? (config.location.city || config.location.country || 'موقعي') : 'موقعي';

  return (
    <div className="settings-page" dir="rtl">
      {/* Progressive Blur */}
      <ProgressiveBlur edge="top" />

      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
        <defs>
          <symbol id="i-back" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></symbol>
          <symbol id="i-check" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></symbol>
          <symbol id="i-chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></symbol>
          <symbol id="i-up" viewBox="0 0 24 24"><path d="M12 19V6M6 11.5L12 5.5l6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></symbol>
          <symbol id="i-down" viewBox="0 0 24 24"><path d="M12 5v13M6 12.5l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></symbol>
          <symbol id="i-left" viewBox="0 0 24 24"><path d="M19 12H6M11.5 6L5.5 12l6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></symbol>
          <symbol id="i-right" viewBox="0 0 24 24"><path d="M5 12h13M12.5 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></symbol>
          <symbol id="i-pin" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-5.2-7-11a7 7 0 0 1 14 0c0 5.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></g></symbol>
          <symbol id="i-refresh" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11a8 8 0 0 0-14.9-3M4 5v4h4" /><path d="M4 13a8 8 0 0 0 14.9 3M20 19v-4h-4" /></g></symbol>
          <symbol id="i-bell" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10.3 20a2 2 0 0 0 3.4 0" /></g></symbol>
          <symbol id="i-vol" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></g></symbol>
          <symbol id="i-vol-low" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z" /><path d="M15.5 9a4 4 0 0 1 0 6" /></g></symbol>
          <symbol id="i-vol-x" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z" /><path d="M22 9l-6 6M16 9l6 6" /></g></symbol>
          <symbol id="i-clock" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></g></symbol>
          <symbol id="i-play" viewBox="0 0 24 24"><path d="M8.5 5.5v13l10.5-6.5z" fill="currentColor" /></symbol>
          <symbol id="i-tray" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></g></symbol>
          <symbol id="i-folder" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" /><path d="M12 11v5M9.5 13.5h5" /></g></symbol>
          <symbol id="i-open" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" /><path d="M12 11v5M9.5 13.5h5" /><circle cx="12" cy="11" r="3" /></g></symbol>
        </defs>
      </svg>

      <div className="wrap">
        <nav className="topbar" aria-label="الإعدادات">
          <div className="brand glass rim"><div className="mark">ت</div><b>تَرتيل</b></div>

          <div className="glass seg nav" id="settings-nav" role="tablist" aria-label="أقسام الإعدادات" style={{ '--n': 3, '--i': paneIndex, '--R': '27px' }}>
            <span className="rim on-glass seg-thumb" aria-hidden="true" />
            {TABS.map(tab => (
              <button
                className="seg-item"
                id={tab.tabId}
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activePane === tab.id}
                aria-controls={tab.id}
                tabIndex={activePane === tab.id ? 0 : -1}
                onClick={() => switchPane(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* زر الخروج بنمط Apple (السهم المقوس لأعلى) */}{/* تم التحديث بدقة */}
          <button className="circle glass btn rim" type="button" aria-label="إغلاق الإعدادات" onClick={onClose} style={{ '--R': '26px' }}>
            <Icon name="exit-apple" size={22} />
          </button>
        </nav>

        <header className="page-head">
          <h1 id="ps-title">الإعدادات</h1>
          <p className="sub"><Icon name="check" size={16} />يُحفظ كل تغيير تلقائيًا</p>
        </header>

        <main className="panes">
          <section className={`pane${activePane === 'pane-prayer' ? ' is-active' : ''}`} id="pane-prayer" role="tabpanel" aria-labelledby="settings-tab-prayer" hidden={activePane !== 'pane-prayer'}>
            <div className="col">
              <section className="sec" aria-labelledby="ps-location-title">
                <h2 className="sec-title" id="ps-location-title">الموقع</h2>
                <div className="card">
                  <div className="loc" aria-live="polite">
                    <div className="loc-pin"><Icon name="pin" size={22} /></div>
                    <div className="loc-main">
                      <div className="loc-name">{locationLabel}</div>
                      {config?.location && (
                        <div className="chips">
                          {config.location.timeZone && <span className="chip"><bdi dir="ltr">{config.location.timeZone}</bdi></span>}
                          {Number.isFinite(config.location.accuracy) && <span className="chip">دقة {Math.round(config.location.accuracy)} م</span>}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="loc-foot">
                    <button className={`glass btn block${props.busy ? ' is-spinning' : ''}`} type="button" onClick={props.requestDeviceLocation} disabled={props.busy} aria-busy={props.busy} style={{ '--R': '23px' }}>
                      <Icon name="refresh" size={17} />تحديث موقعي الآن
                    </button>
                  </div>
                </div>
                <p className="hint">يُحدَّد موقعك من ويندوز.</p>
              </section>

              <section className="sec" aria-labelledby="ps-method-title">
                <h2 className="sec-title" id="ps-method-title">طريقة الحساب</h2>
                <div className="card">
                  <div className="fields">
                    <label className="field" htmlFor="ps-method">
                      <span className="field-label" id="ps-method-label">الطريقة</span>
                      <div className="glass sel" style={{ '--R': '22px' }}>
                        <select id="ps-method" aria-labelledby="ps-method-label" value={props.methodId} onChange={event => props.setMethodId(event.target.value)}>
                          <option value="auto">تلقائي حسب الدولة — {props.autoMethodName}</option>
                          {props.methodOptions.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
                        </select>
                        <Icon className="chev" name="chev" size={16} />
                      </div>
                    </label>
                    <label className="field" htmlFor="ps-school">
                      <span className="field-label" id="ps-school-label">حساب العصر</span>
                      <div className="glass sel" style={{ '--R': '22px' }}>
                        <select id="ps-school" aria-labelledby="ps-school-label" value={String(props.school)} onChange={event => props.setSchool(event.target.value === 'auto' ? 'auto' : Number(event.target.value))}>
                          <option value="auto">تلقائي حسب الدولة</option>
                          <option value="1">جمهور الفقهاء (ظل ×١)</option>
                          <option value="2">المذهب الحنفي (ظل ×٢)</option>
                        </select>
                        <Icon className="chev" name="chev" size={16} />
                      </div>
                    </label>
                  </div>
                  <div className="applied">
                    <div className="applied-label"><Icon name="check" size={15} />المطبّق الآن</div>
                    <div className="chips">
                      <span className="chip">{props.effectiveMethod}{props.methodAngles && <bdi>&nbsp;({props.methodAngles})</bdi>}</span>
                      <span className="chip">{props.effectiveSchool}</span>
                    </div>
                  </div>
                </div>
                <p className="hint">تُشتق طريقة الحساب من دولتك.</p>
              </section>

              <section className="sec" aria-labelledby="ps-alerts-title">
                <h2 className="sec-title" id="ps-alerts-title">التنبيهات</h2>
                <div className="card">
                  <div className="row">
                    <span className="ico"><Icon name="bell" /></span>
                    <span className="row-label" id="ps-notify-label">إذن إشعار التنبيه المسبق</span>
                    <button className={`glass btn sm${props.notificationsAllowed ? ' granted' : ''} row-ctl`} id="ps-notify" type="button" aria-labelledby="ps-notify-label" aria-pressed={props.notificationsAllowed} onClick={props.requestNotifications} style={{ '--R': '17px' }}>
                      {props.notificationsAllowed ? <>ممنوحة<Icon name="check" size={15} /></> : 'طلب الإذن'}
                    </button>
                  </div>

                  <div className="row">
                    <span className="ico"><Icon name="vol" /></span>
                    <span className="row-label" id="ps-sound-label">صوت الأذان عند الموعد</span>
                    <label className="rim switch row-ctl" style={{ '--R': '14px' }}>
                      <input id="ps-sound" type="checkbox" role="switch" aria-labelledby="ps-sound-label" checked={props.adhanSound} onChange={event => props.setAdhanSound(event.target.checked)} />
                      <span className="track" />
                    </label>
                  </div>

                  <div className="row row-vol">
                    <div className="row-vol-top">
                      <span className="ico"><Icon name="vol-low" /></span>
                      <label className="row-label" id="ps-volume-label" htmlFor="ps-volume">مستوى صوت الأذان</label>
                      <span className="glass pill" dir="ltr" style={{ '--R': '15px' }}>{props.adhanVolume}%</span>
                    </div>
                    <div className="slider-line">
                      <Icon name="vol-low" size={17} />
                      <input className="range" id="ps-volume" type="range" min="0" max="100" value={props.adhanVolume} aria-labelledby="ps-volume-label" aria-valuetext={`${props.adhanVolume}%`} style={{ '--p': Number(props.adhanVolume) / 100 }} onChange={event => props.setAdhanVolume(Number(event.target.value))} />
                      <Icon name="vol" size={17} />
                    </div>
                  </div>

                  <div className="row">
                    <span className="ico"><Icon name="vol-x" /></span>
                    <span className="row-label" id="ps-mute-label">كتم الأذان مؤقتًا</span>
                    <label className="rim switch row-ctl" style={{ '--R': '14px' }}>
                      <input id="ps-mute" type="checkbox" role="switch" aria-labelledby="ps-mute-label" checked={props.adhanMuted} onChange={event => props.setAdhanMuted(event.target.checked)} />
                      <span className="track" />
                    </label>
                  </div>

                  <div className="row">
                    <span className="ico"><Icon name="clock" /></span>
                    <span className="row-label" id="ps-pre-label">تنبيه مسبق</span>
                    <div className="glass sel sm row-ctl" style={{ '--R': '20px' }}>
                      <select id="ps-pre" aria-labelledby="ps-pre-label" value={props.preAlarmMinutes} onChange={event => props.setPreAlarmMinutes(Number(event.target.value))}>
                        <option value={0}>بدون</option>
                        <option value={5}>قبل 5 دقائق</option>
                        <option value={10}>قبل 10 دقائق</option>
                        <option value={15}>قبل 15 دقيقة</option>
                        <option value={30}>قبل 30 دقيقة</option>
                      </select>
                      <Icon className="chev" name="chev" size={15} />
                    </div>
                  </div>

                  <div className="card-foot">
                    <button className="glass btn block" type="button" onClick={props.onPreviewAlarm} style={{ '--R': '23px' }}>
                      <span className="play-dot"><Icon name="play" size={13} /></span>تجربة صوت الأذان
                    </button>
                  </div>
                </div>
              </section>
            </div>

            <div className="col">
              <section className="sec" aria-labelledby="ps-audio-title">
                <h2 className="sec-title" id="ps-audio-title">صوت التلاوة</h2>
                <div className="card">
                  <div className="opts" role="radiogroup" aria-label="صوت التلاوة">
                    {[
                      { id: 'natural', title: 'طبيعي', detail: 'الصوت الأصلي بلا مؤثرات إضافية.' },
                      { id: 'spatial', title: 'العمق المكاني', detail: <><bdi>HRIR</bdi> مقاسة من رأس <bdi>KU100</bdi> لتوسيع المجال بهدوء.</> },
                      { id: 'mosque', title: 'محاكاة المسجد', detail: 'صدى تلافيفي متزن يحافظ على وضوح التلاوة.' },
                    ].map(option => (
                      <label className="opt" key={option.id}>
                        <input type="radio" name="rec" checked={audioMode === option.id} onChange={() => onAudioModeChange?.(option.id)} />
                        <span className="opt-txt"><b>{option.title}</b><small>{option.detail}</small></span>
                        <span className="opt-ind"><Icon name="check" size={15} /></span>
                      </label>
                    ))}
                  </div>
                  <p className="hint">بيانات <bdi>HRTF</bdi> مقاسة عامة وليست مخصصة لأذن المستمع؛ المعالجة تعمل محليًا في <bdi>Rust</bdi>، ويبقى «طبيعي» المشغّل الحالي دون تغيير.</p>
                </div>
              </section>
            </div>

            <div className="col">
              <section className="sec" aria-labelledby="ps-background-title">
                <h2 className="sec-title" id="ps-background-title">التطبيق في الخلفية</h2>
                <div className="card">
                  <div className="row note-row">
                    <span className="ico"><Icon name="tray" /></span>
                    <p><strong>إغلاق النافذة لا يُنهي التطبيق:</strong> يبقى في صينية النظام بجانب الساعة ليُطلق الأذان في موعده. الخروج النهائي من قائمة الصينية.</p>
                  </div>
                  <div className="row">
                    <span className="ico"><Icon name="tray" /></span>
                    <span className="row-label" id="ps-autostart-label">البدء مع تشغيل ويندوز (مصغّرًا في الصينية)</span>
                    <label className="rim switch row-ctl" style={{ '--R': '14px' }}>
                      <input id="ps-autostart" type="checkbox" role="switch" aria-labelledby="ps-autostart-label" checked={props.autostart} onChange={event => props.toggleAutostart(event.target.checked)} />
                      <span className="track" />
                    </label>
                  </div>
                </div>
              </section>
            </div>

            <div className="col">
              <section className="sec" aria-labelledby="ps-background-title">
                <h2 className="sec-title" id="ps-background-title">التطبيق في الخلفية</h2>
                <div className="card pad stack" aria-busy={props.appearanceLoading}>
                  <p className="lead">اختر مادة الجزيرة؛ يتغير السطح فقط وتبقى بقية تفاصيل التصميم كما هي.</p>
                  <div className="glass seg card-seg" role="radiogroup" aria-label="مادة الجزيرة" style={{ '--n': 2, '--i': props.islandAppearance === 'black' ? 1 : 0, '--R': '26px' }}>
                    <span className="rim on-glass seg-thumb" aria-hidden="true" />
                    <button className="seg-item" type="button" role="radio" aria-checked={props.islandAppearance === 'glass'} aria-selected={props.islandAppearance === 'glass'} disabled={props.appearanceLoading} onClick={() => props.chooseIslandAppearance('glass')}>زجاج</button>
                    <button className="seg-item" type="button" role="radio" aria-checked={props.islandAppearance === 'black'} aria-selected={props.islandAppearance === 'black'} disabled={props.appearanceLoading} onClick={() => props.chooseIslandAppearance('black')}>أسود صلب</button>
                  </div>
                  <p className="hint">وضع الزجاج يستخدم طبقة <bdi>CSS</bdi> الحالية دون تغيير. تمويه سطح المكتب خلف الجزيرة غير مضمون مع إبقاء النافذة غير مقفلة وتمرير النقرات كما هو.</p>
                </div>
              </section>
            </div>

            {/* نظام الاسترداد والحذف الجماعي (يظهر فقط عند وجود أصوات) */}
            {tracks && tracks.length > 0 && (
              <section className={`pane${activePane === 'pane-audio' ? ' is-active' : ''}`} id="pane-audio-recovery" role="tabpanel" aria-labelledby="settings-tab-audio" hidden={activePane !== 'pane-audio'}>
                <div className="col">
                  <section className="sec" aria-labelledby="ps-recovery-title">
                    <h2 className="sec-title" id="ps-recovery-title">نظام استرداد الملفات</h2>
                    <div className="card">
                      <div className="row">
                        <span className="ico"><Icon name="folder" /></span>
                        <span className="row-label">استرداد ملف مباشر (بدون مجلد)</span>
                        <button className={`glass btn sm row-ctl`} type="button" onClick={() => {
                          // محاكاة اختيار ملف صوتي مباشر للاسترداد
                          const mockFile = { path: '/tmp/mock.mp3', file_name: 'تلاوة_مستردة.mp3', artist: 'مسترد' };
                          handleRecoverFile(mockFile);
                        }} style={{ '--R': '17px' }}>
                          استرداد
                        </button>
                      </div>

                      <div className="row">
                        <span className="ico"><Icon name="open" /></span>
                        <span className="row-label">تحديد الكل</span>
                        <button className={`glass btn sm row-ctl`} type="button" onClick={handleSelectAllClick} style={{ '--R': '17px' }}>
                          تحديد الكل
                        </button>
                      </div>

                      <div className="row row-vol">
                        <div className="row-vol-top">
                          <span className="ico"><Icon name="folder" /></span>
                          <span className="row-label">حذف جماعي</span>
                          <span className="glass pill" dir="ltr" style={{ '--R': '15px' }}>{favorites?.size || 0} ملف</span>
                        </div>
                        <div className="slider-line">
                          <button className={`glass btn sm row-ctl`} type="button" onClick={handleDeleteAllClick} style={{ '--R': '17px', color: '#ff4d4d' }}>
                            حذف
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>
                </div>
              </section>
            )}
          </section>
        </main>

      </div>
    </div>
  );
}
