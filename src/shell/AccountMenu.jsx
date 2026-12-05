import { useEffect, useRef, useState } from 'react';
import { Button, Icon, Modal } from '../components.jsx';
import { PasswordField } from '../features/auth/SignIn.jsx';
import { SessionList } from '../features/auth/Accounts.jsx';
import { CommandForm } from '../features/operations/forms.jsx';
import { sendJSON } from '../lib/api.mjs';
import './account-menu.css';

const maskPhone = phone => phone ? phone.slice(0, 4) + ' ••• ••' + phone.slice(-2) : '';
const titles = { personal: 'Personal information', password: 'Change password', sessions: 'Active sessions', signout: 'Sign out', language: 'Interface language' };
const swahili = {
  'Language': 'Lugha', 'Interface language': 'Lugha ya kiolesura', 'English': 'Kiingereza', 'Kiswahili': 'Kiswahili',
  'Choose interface language': 'Chagua lugha ya kiolesura', 'This changes HOUZEY labels only. Notices remain in the language they were written in.':
    'Hii hubadilisha maandishi ya HOUZEY pekee. Taarifa hubaki katika lugha zilizoandikwa.',
  'Personal information': 'Taarifa binafsi', 'Account and contact details': 'Maelezo ya akaunti na mawasiliano',
  'Notifications': 'Arifa', 'Manage push on this device': 'Dhibiti arifa za push kwenye kifaa hiki',
  'Change password': 'Badilisha nenosiri', 'Update your sign-in credentials': 'Sasisha taarifa zako za kuingia',
  'Active sessions': 'Vifaa vilivyoingia', 'Review and sign out devices': 'Kagua na utoe vifaa', 'Help & support': 'Msaada', 'Sign out': 'Toka',
  'Back to account': 'Rudi kwenye akaunti', 'My HOUZEY account': 'Akaunti yangu ya HOUZEY',
};
function Row({ icon, title, detail, onClick, danger = false }) {
  return <button type="button" className={'account-menu-row' + (danger ? ' account-menu-danger' : '')} onClick={onClick}>
    <Icon name={icon} size={21}/><span><strong>{title}</strong>{detail && <small>{detail}</small>}</span><Icon name="chevronRight" size={17}/>
  </button>;
}
function useMobile() {
  const [mobile, setMobile] = useState(() => matchMedia('(max-width: 820px)').matches);
  useEffect(() => { const mq = matchMedia('(max-width: 820px)'); const change = e => setMobile(e.matches); mq.addEventListener('change', change); return () => mq.removeEventListener('change', change); }, []);
  return mobile;
}
// Desktop nonmodal surface. Mobile uses the existing native dialog.
function AnchoredMenu({ anchor, close, children, label }) {
  const ref = useRef(null);
  const [position, setPosition] = useState(null);
  useEffect(() => {
    const update = () => { const rect = anchor.current?.getBoundingClientRect(); if (rect) setPosition({ top: rect.bottom + 8, right: Math.max(12, innerWidth - rect.right) }); };
    update();
    const previous = anchor.current;
    const element = ref.current;
    const frame = requestAnimationFrame(() => ref.current?.querySelector('button')?.focus({ preventScroll: true }));
    const outside = event => { if (!ref.current?.contains(event.target) && !anchor.current?.contains(event.target)) close(); };
    const key = event => { if (event.key === 'Escape') { event.preventDefault(); close(); } };
    document.addEventListener('click', outside); document.addEventListener('keydown', key);
    window.addEventListener('resize', update); window.addEventListener('scroll', update, true);
    return () => { cancelAnimationFrame(frame); document.removeEventListener('click', outside); document.removeEventListener('keydown', key); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); if (element?.contains(document.activeElement) && previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, [anchor, close]);
  return <section ref={ref} id="houzey-account-menu" className="account-popover" role="dialog" aria-label={label} style={position ?? { visibility: 'hidden' }}>{children}</section>;
}
export default function AccountMenu({ account, context, section = 'menu', anchor, open, close, closeMenu, install, signOut, sessionEnded, openPushSettings, help, setDirty, setLocked, locale = 'en', onLocaleChange = () => {} }) {
  const mobile = useMobile();
  const t = value => locale === 'sw' ? swahili[value] ?? value : value;
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const idField = useRef(null);
  const pending = useRef(false);
  async function perform(fn) {
    if (pending.current) return false;
    pending.current = true; setLocked(true); setBusy(true);
    try { await fn(); return true; }
    catch (error) { setNotice(error.message || 'Could not complete the action. Try again.'); return false; }
    finally { pending.current = false; setLocked(false); setBusy(false); }
  }
  const menu = <div className="account-menu stack-tight">
    <div className="account-menu-identity"><span className="account-avatar"><Icon name="user" size={26}/></span><div><strong>{account.name || 'My account'}</strong><small>{maskPhone(account.phone)}</small>{context && <small>{context}</small>}</div></div>
    <Row icon="user" title={t('Personal information')} detail={t('Account and contact details')} onClick={() => open('personal')}/>
    <Row icon="settings" title={t('Language')} detail={t(locale === 'sw' ? 'Kiswahili' : 'English')} onClick={() => open('language')}/>
    {account.mode === 'phone' && <>
      <Row icon="bell" title={t('Notifications')} detail={t('Manage push on this device')} onClick={openPushSettings}/>
      <Row icon="settings" title={t('Change password')} detail={t('Update your sign-in credentials')} onClick={() => open('password')}/>
      <Row icon="checklist" title={t('Active sessions')} detail={t('Review and sign out devices')} onClick={() => open('sessions')}/>
    </>}
    {install && <Row icon="download" title="Install HOUZEY" detail="Add to your home screen" onClick={async () => { try { await install(); closeMenu(); } catch { setNotice('Installation was unavailable. Use your browser menu.'); } }}/>}
    <Row icon="help" title={t('Help & support')} onClick={help}/>
    {account.mode === 'phone' && <Row icon="left" title={t('Sign out')} danger onClick={() => open('signout')}/>}
    {notice && <p role="status">{notice}</p>}
  </div>;
  if (section === 'menu') return mobile ? <Modal title={t('My HOUZEY account')} size="account-sheet" onClose={close}>{menu}</Modal>
    : <AnchoredMenu anchor={anchor} close={closeMenu} label={t('My HOUZEY account')}>{menu}</AnchoredMenu>;
  return <Modal title={t(titles[section] || 'My account')} size="account-settings" onClose={close}>
    <div className="stack" onInputCapture={event => { if (event.target.type === 'password') setDirty(true); }}>
      <Button tone="ghost" icon="left" disabled={busy} onClick={() => open('menu')}>{t('Back to account')}</Button>
      {section === 'personal' && <>
        <p><strong>{account.name || 'My account'}</strong></p>
        {account.phone && <p>{account.phone}</p>}
        <label className="pilot-field"><span>Account ID</span><input ref={idField} readOnly value={account.id} onFocus={event => event.currentTarget.select()}/></label>
        <Button icon="copy" onClick={async () => { try { await navigator.clipboard.writeText(account.id); setNotice('Account ID copied.'); } catch { idField.current?.focus(); idField.current?.select(); setNotice('Copy the selected account ID.'); } }}>Copy account ID</Button>
        <p className="muted">This ID is not your rent payment reference.</p>
      </>}
      {section === 'language' && <>
        <fieldset className="account-language-options">
          <legend>{t('Choose interface language')}</legend>
          {['en', 'sw'].map(value => <label key={value}>
            <input type="radio" name="interface-language" value={value} checked={locale === value} onChange={() => onLocaleChange(value)} />
            <span>{t(value === 'en' ? 'English' : 'Kiswahili')}</span>
          </label>)}
        </fieldset>
        <p className="muted">{t('This changes HOUZEY labels only. Notices remain in the language they were written in.')}</p>
      </>}
      {section === 'password' && <CommandForm label="Save new password" busy={busy} run={input => perform(async () => { await sendJSON('/auth/change-password', input); setDirty(false); sessionEnded('Password updated. Sign in again.'); })}>
        <PasswordField name="currentPassword" label="Current password"/>
        <PasswordField name="password" label="New password" purpose="new-password"/>
        <PasswordField name="confirmation" label="Confirm new password" purpose="new-password"/>
        <p className="muted">Use at least 15 characters. Changing your password signs you out on all devices.</p>
      </CommandForm>}
      {section === 'sessions' && <SessionList sessionEnded={sessionEnded} onPending={setLocked} />}
      {section === 'signout' && <><p>Sign out of HOUZEY on this device?</p><Button tone="primary" disabled={busy} onClick={() => perform(signOut)}> {busy ? 'Signing out…' : 'Sign out'}</Button></>}
      {notice && <p role="status" className="pilot-info">{notice}</p>}
    </div>
  </Modal>;
}
