import { isElimination } from '../../lib/wheel.js';
import { IconPlay } from '../../components/common.jsx';

/**
 * Every spin, newest first. The latest spin for a week counts; earlier ones were
 * replaced by a re-spin and stay, crossed out, so a re-spin always shows.
 * Spins flagged hidden (not watched yet) show ??? instead of the bozo.
 */
export default function WheelLog({ spins, allSpins, pname, weekN, replaced, busy, onReplay }) {
  if (!spins.length) return null;
  return (
    <section className="group">
      <h3 className="group-title">Past spins</h3>
      <ol className="list log">
        {spins.slice(0, 12).map((s) => {
          const n = weekN(s.week_id);
          const idx = allSpins.filter((x) => x.week_id === s.week_id).findIndex((x) => x.id === s.id);
          const old = replaced(s);
          return (
            <li key={s.id} className={old ? 'is-replaced' : ''}>
              <span className="log-wk">Wk {n ?? '?'}</span>
              <span className="log-who">
                {s.hidden ? <b className="is-hidden">???</b> : old ? <s>{pname(s.landed_id)}</s> : <b>{pname(s.landed_id)}</b>}
                <small>{s.hidden ? 'Tap ▶ to find out' : old ? 'Replaced' : `${isElimination(s) ? 'Last of' : 'Out of'} ${s.pool.length}${idx > 0 ? ' · re-spin' : ''}`}</small>
              </span>
              <span className="log-acts">
                <button type="button" className="round-btn play" disabled={busy} onClick={() => onReplay(s)}
                  aria-label={`Watch the Week ${n ?? ''} spin again`} title="Watch again"><IconPlay /></button>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="fine center">The server decides every spin. Nobody can rig it.</p>
    </section>
  );
}
