import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components.jsx';
import { request, sendJSON } from '../../lib/api.mjs';
import { decodePushKey, supportsMessagePush } from '../../lib/message-notifications.mjs';
import { useOnline } from '../../lib/useResource.js';

export default function MessagePushSettings() {
  const online = useOnline();
  const [version, setVersion] = useState(0);
  const [device, setDevice] = useState({ state: 'loading' });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const pending = useRef(null);
  const check = () => setVersion(value => value + 1);

  useEffect(() => {
    let cancelled = false;
    const show = value => { if (!cancelled) setDevice(value); };
    async function load() {
      if (!supportsMessagePush()) return show({ state: 'unsupported' });
      if (!online) return show({ state: 'offline' });
      show({ state: 'loading' });
      try {
        const [{ publicKey }, registration] = await Promise.all([
          request('/push/config'),
          navigator.serviceWorker.getRegistration('/'),
        ]);
        if (!publicKey) return show({ state: 'unavailable' });
        if (!registration?.active) return show({ state: 'installing' });
        const subscription = await registration.pushManager.getSubscription();
        const status = subscription ? await sendJSON('/push/subscriptions/status', { endpoint: subscription.endpoint }) : null;
        show({
          state: 'ready', registration, key: decodePushKey(publicKey), subscription,
          subscribed: status?.subscribed === true, permission: Notification.permission,
        });
      } catch {
        show({ state: 'error' });
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [online, version]);

  async function enable() {
    if (busy || device.state !== 'ready') return;
    setBusy(true);
    setFeedback(null);
    try {
      // Start subscribe directly in the button handler so browsers that require a gesture can prompt.
      const subscription = await device.registration.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: device.key,
      });
      pending.current = subscription.endpoint;
      const result = await sendJSON('/push/subscriptions', subscription.toJSON());
      if (!result.subscribed) throw new Error('Push enrollment was not confirmed.');
      pending.current = null;
      setDevice(value => ({ ...value, subscription, subscribed: true, permission: Notification.permission }));
      setFeedback({ text: 'Push notifications are on for this device.' });
    } catch {
      setFeedback({ error: true, text: Notification.permission === 'denied'
        ? 'Your browser blocked notifications. Allow them for HOUZEY in your device or browser settings.'
        : 'Could not turn on push notifications. Try again.' });
      check();
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    const { subscription, subscribed } = device;
    if (!subscription || busy) return;
    setBusy(true);
    setFeedback(null);
    let stopped = false;
    try {
      if (subscribed) {
        await sendJSON('/push/subscriptions', { endpoint: subscription.endpoint }, { method: 'DELETE' });
        stopped = true;
        setDevice(value => ({ ...value, subscribed: false }));
      }
      const removed = await subscription.unsubscribe();
      if (!removed && await device.registration.pushManager.getSubscription()) {
        throw new Error('Browser subscription is still active.');
      }
      pending.current = null;
      setDevice(value => ({ ...value, subscription: null, subscribed: false }));
      setFeedback({ text: subscribed ? 'Push notifications are off for this device.' : 'Old browser subscription cleared. You can now turn on push.' });
    } catch {
      setFeedback({ error: true, text: stopped
        ? 'HOUZEY stopped sending push to this device. The browser subscription could not be cleared.'
        : 'Could not update this device. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  const { state, permission, subscribed, subscription } = device;
  const hasUnlinkedSubscription = subscription && !subscribed && subscription.endpoint !== pending.current;
  return <div className="stack-tight" aria-busy={busy || state === 'loading'}>
    {state === 'loading' && <p role="status">Checking this device…</p>}
    {state === 'offline' && <p role="status">Reconnect to manage push notifications.</p>}
    {state === 'unsupported' && <p role="status">Push is unavailable in this browser. On iPhone or iPad, add HOUZEY to your Home Screen and open it from there.</p>}
    {state === 'unavailable' && <p role="status">Push is unavailable for this session. You can still read messages in HOUZEY.</p>}
    {state === 'installing' && <p role="status">HOUZEY is getting this browser ready. Refresh the app if push stays unavailable.</p>}
    {state === 'error' && <p role="alert" className="pilot-error">Could not check push notifications for this device.</p>}
    {['installing', 'error'].includes(state) && <Button icon="retry" onClick={check}>Try again</Button>}
    {state === 'ready' && <>
      <p role="status">{subscribed && permission !== 'denied' ? 'On for this device.' : 'Off for this device.'}</p>
      {permission === 'denied' && <p>Allow HOUZEY notifications in your device or browser settings, then check again.</p>}
      {subscribed && <Button disabled={busy} onClick={disable}>Turn off on this device</Button>}
      {hasUnlinkedSubscription && <>
        <p>This browser has a previous subscription. Clear it before turning on notifications for this account.</p>
        <Button disabled={busy} onClick={disable}>Clear previous subscription</Button>
      </>}
      {!subscribed && !hasUnlinkedSubscription && permission !== 'denied' &&
        <Button tone="primary" icon="bell" disabled={busy} onClick={enable}>Turn on for this device</Button>}
      {permission === 'denied' && <Button icon="retry" onClick={check}>Check permission again</Button>}
    </>}
    {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'pilot-error' : 'muted'}>{feedback.text}</p>}
  </div>;
}
