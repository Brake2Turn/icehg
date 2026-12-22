import { useRef, useState } from 'react';
import { Link } from 'react-router';
import type { Pace } from '../../engine';
import pkg from '../../package.json';
import { Screen } from '../components/Screen';
import { PACE_LABEL } from '../features/feed/paceLabels';
import { useSettings } from '../store/settings';

export function Settings() {
  const { defaultPace, setDefaultPace, devTools, setDevTools, sound, setSound, toasts, setToasts, keepAwake, setKeepAwake } = useSettings();
  const taps = useRef(0);
  const [msg, setMsg] = useState('');
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

  return (
    <Screen title="Settings">
      <div className="flex flex-col gap-4">
        <section className="glass rounded-2xl p-4">
          <div className="text-sm text-mute mb-2">Default pace</div>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(PACE_LABEL) as Pace[]).map((p) => (
              <button key={p} onClick={() => setDefaultPace(p)} className={`rounded-xl px-3 py-2 text-left border ${defaultPace === p ? 'border-gold bg-gold/10' : 'border-line'}`}>
                <div className="font-medium">{PACE_LABEL[p].name}</div>
                <div className="text-xs text-mute">{PACE_LABEL[p].detail}</div>
              </button>
            ))}
          </div>
        </section>

        <section className="glass rounded-2xl p-4 flex flex-col gap-4">
          <div className="font-display uppercase tracking-wider text-base">While watching</div>
          <Toggle label="Sound" detail={isIos ? 'The cannon, when someone dies. Follows the silent switch on iPhone.' : 'The cannon, when someone dies.'} on={sound} onChange={setSound} />
          <Toggle label="Keep the screen on" detail="While a game is playing." on={keepAwake} onChange={setKeepAwake} />
          <div>
            <div className="font-medium">Pop-up updates</div>
            <div className="text-xs text-mute mb-2">Over the map, as things happen. At 5x and faster, only the big moments pop up.</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['all', 'All'],
                  ['major', 'Big moments'],
                  ['off', 'Off'],
                ] as const
              ).map(([v, label]) => (
                <button key={v} onClick={() => setToasts(v)} className={`rounded-xl py-2 border text-sm ${toasts === v ? 'border-gold text-gold bg-gold/10' : 'border-line'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="glass rounded-2xl p-4 text-sm leading-relaxed">
          <div className="font-display uppercase tracking-wider text-base mb-2">How to install</div>
          {isIos ? (
            <ol className="list-decimal pl-5 space-y-1">
              <li>Open this page in <b>Safari</b>.</li>
              <li>Tap the <b>Share</b> button (square with an arrow).</li>
              <li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li>
              <li>Always open ICEHG from the home-screen icon, so your games are kept.</li>
            </ol>
          ) : (
            <ol className="list-decimal pl-5 space-y-1">
              <li>Open this page in <b>Chrome</b>.</li>
              <li>Tap the <b>⋮</b> menu, then <b>Install app</b> (or <b>Add to Home screen</b>).</li>
              <li>Open ICEHG from the new icon.</li>
            </ol>
          )}
        </section>

        {devTools && (
          <section className="glass rounded-2xl p-4">
            <div className="font-display uppercase tracking-wider text-base mb-2">Developer tools</div>
            <div className="flex flex-col gap-2">
              <Link className="btn btn-ghost" to="/lab">
                Event Lab
              </Link>
              <Link className="btn btn-ghost" to="/lab/stats">
                Sim stats
              </Link>
              <button className="btn btn-ghost text-sm text-mute" onClick={() => setDevTools(false)}>
                Hide developer tools
              </button>
            </div>
          </section>
        )}

        <button
          className="text-center text-xs text-mute py-4 select-none"
          onClick={() => {
            taps.current++;
            if (devTools) return;
            const left = 7 - taps.current;
            if (left <= 0) {
              setDevTools(true);
              setMsg('Developer tools unlocked.');
            } else if (left <= 3) setMsg(`${left} more…`);
          }}
        >
          I Could Eat a Horse Games · version {pkg.version}
          {msg && <div className="text-gold mt-1">{msg}</div>}
        </button>
      </div>
    </Screen>
  );
}

function Toggle({ label, detail, on, onChange }: { label: string; detail: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className="flex items-center gap-3 text-left" onClick={() => onChange(!on)} role="switch" aria-checked={on}>
      <div className="flex-1">
        <div className="font-medium">{label}</div>
        <div className="text-xs text-mute">{detail}</div>
      </div>
      <span className={`w-11 h-6 rounded-full p-0.5 transition-colors ${on ? 'bg-gold' : 'bg-white/15'}`}>
        <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}
