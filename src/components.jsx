import { useEffect, useId, useRef } from 'react';
import {
  Bell, ChartNoAxesColumn, House, Landmark, Mails, Settings, Wallet, Wrench, ArrowLeft, ArrowRight, Building2, CalendarDays, Check, ChevronRight, CircleAlert, CircleHelp, Copy,
  Download, Ellipsis, FileCheck2, FileText, FolderOpen, ListChecks, Plus, Printer, ReceiptText, RotateCcw, Search, Upload, UserRound, Users, X,
} from 'lucide-react';

const icons = {
  bell: Bell, chart: ChartNoAxesColumn, overview: House, bank: Landmark, message: Mails, settings: Settings, wallet: Wallet, wrench: Wrench,
  alert: CircleAlert, approved: FileCheck2, buildings: Building2, calendar: CalendarDays, check: Check, more: Ellipsis,
  checklist: ListChecks, chevronRight: ChevronRight, close: X, copy: Copy, document: FileText, download: Download,
  folder: FolderOpen, help: CircleHelp, left: ArrowLeft, plus: Plus, print: Printer, receipt: ReceiptText,
  retry: RotateCcw, right: ArrowRight, search: Search, upload: Upload, user: UserRound, users: Users,
};

export function Icon({ name, size = 18, ...props }) {
  const Glyph = icons[name] ?? CircleHelp;
  return <Glyph size={size} strokeWidth={1.75} aria-hidden="true" {...props} />;
}

export function Button({ children, icon, endIcon, tone = 'default', className = '', type = 'button', ...rest }) {
  return <button type={type} className={'button button--' + tone + ' ' + className} {...rest}>
    {icon && <Icon name={icon} size={17} />}{children}{endIcon && <Icon name={endIcon} size={16} />}
  </button>;
}

export function IconButton({ label, icon, className = '', ...props }) {
  return <button type="button" title={label} aria-label={label} className={'icon-button ' + className} {...props}><Icon name={icon} size={19} /></button>;
}

export function Tag({ children, tone, dot = true }) {
  return <span className={'tag tag--' + (tone ?? 'neutral')}>{dot && <span className="tag-dot" />}{children}</span>;
}

export function IconTile({ icon, tone = 'moss', className = '' }) {
  return <span className={'icon-tile icon-tile--' + tone + ' ' + className}><Icon name={icon} size={19} /></span>;
}

export function Brand({ compact = false }) {
  return <div className={'brand' + (compact ? ' brand--compact' : '')}>
    <img src="/assets/houzey.svg" width="36" height="36" alt="" />
    <span>HOUZEY<span className="brand-suffix"> ERP</span></span>
  </div>;
}

export function SectionHeading({ title, subtitle, action, icon }) {
  return <header className="section-heading">
    <div>{icon && <Icon name={icon} />}{typeof title === 'string' ? <h2>{title}</h2> : title}{subtitle && <p>{subtitle}</p>}</div>
    {action}
  </header>;
}

export function TabBar({ items, active, onChange, label = 'Sections' }) {
  return <div className="tabs" role="group" aria-label={label}>{items.map(item => {
    const { id, label } = typeof item === 'string' ? { id: item, label: item } : item;
    return <button key={id} type="button" aria-pressed={id === active} className={id === active ? 'active' : ''}
      onClick={() => onChange(id)}>{label}</button>;
  })}</div>;
}

export function Modal({ title, subtitle, icon, children, footer, onClose, size = 'normal', drawer = false }) {
  const dialog = useRef(null);
  const backdropDown = useRef(false);
  const label = useId();
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element.showModal();
    document.body.classList.add('has-dialog');
    const focus = element.querySelector('[data-start-focus]');
    focus?.focus();
    return () => {
      element.close();
      if (!document.querySelector('dialog[open]')) document.body.classList.remove('has-dialog');
      if (previous?.isConnected && !document.querySelector('dialog[open]')) previous.focus({ preventScroll: true });
    };
  }, []);
  return <dialog
    ref={dialog} className={'dialog dialog--' + size + (drawer ? ' dialog--drawer' : '')} aria-labelledby={label}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onPointerDown={event => { backdropDown.current = event.target === dialog.current; }}
    onClick={event => { if (backdropDown.current && event.target === dialog.current) onClose(); backdropDown.current = false; }}>
    <div className="dialog-shell">
      <header className="dialog-header">
        <div>{icon && <IconTile icon={icon} />}<h2 id={label}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        <IconButton label="Close dialog" icon="close" onClick={onClose} />
      </header>
      <div className="dialog-body">{children}</div>
      {footer && <footer className="dialog-footer">{footer}</footer>}
    </div>
  </dialog>;
}
