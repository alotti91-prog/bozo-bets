import { useState } from 'react';
import { supabase, friendly } from '../../lib/supabase.js';
import { parseOdds } from '../../lib/odds.js';
import { toast, store } from '../../lib/ui.js';
import { SPORTS as LIVE_SPORTS } from '../../lib/espn.js';
import { pickText, betProblem, emptyPick, pickFromBet, betFromPick, kickedOff } from '../../lib/bets.js';
import BetPicker from '../../components/BetPicker.jsx';

const SPORTS = ['NFL', 'NCAAF', 'NBA', 'NHL', 'MLB', 'Soccer', 'Other'];
const HINT = 'American odds, like −110 or +150. Tap the sign to flip it.';

// Add or edit a leg, inside the Add-a-leg sheet: pick it from this week's games (tracks live)
// or type it. A new leg always opens on this week's games; typing is the fallback.
// Keeps a draft until saved, so closing the sheet loses nothing (typed text included).
export default function LegForm({ week, editing, options, me, isAdmin, locked, pname, onDone, onCancel }) {
  const draftKey = 'bz-draft-' + week.id;
  const draft = editing ? null : store.get(draftKey, null);
  // Whose leg: the one being edited, else the draft's, else your own (admins can add anyone's), else the first missing.
  const [player, setPlayer] = useState(() => {
    if (editing) return editing.player_id;
    if (draft && options.some((p) => p.id === draft.player)) return draft.player;
    if (me && options.some((p) => p.id === me)) return me;
    return options[0]?.id || '';
  });
  const [choosing, setChoosing] = useState(false); // admins: "Change" opens the Whose-leg dropdown
  const [pick, setPick] = useState(editing ? editing.pick : draft?.pick || '');
  const [sign, setSign] = useState(editing ? (editing.odds > 0 ? '+' : '-') : draft?.sign || '-');
  const [odds, setOdds] = useState(editing ? String(Math.abs(editing.odds)) : draft?.odds || '');
  const [oddsAuto, setOddsAuto] = useState(!editing && !!draft?.oddsAuto); // odds came from DraftKings, not typed
  const [sport, setSport] = useState(editing ? editing.sport : draft?.sport || 'NFL');
  // 'pick' = choose from this week's games (tracks live); 'type' = free text, for anything else.
  // New legs always start on 'pick'. A typed leg reopens typed when you edit it.
  const [mode, setMode] = useState(editing && !editing.bet ? 'type' : 'pick');
  const [b, setB] = useState(editing?.bet ? pickFromBet(editing.bet) : draft?.b || emptyPick());
  const [hint, setHint] = useState({ text: HINT, err: false });
  const [busy, setBusy] = useState(false);

  if (locked && !isAdmin) {
    return options.length ? <p className="note">Picks are locked for this week. Ask the commish if you need a change.</p> : null;
  }
  if (!editing && !options.length) {
    if (!isAdmin && !me) return <p className="note">Pick your name in Settings to add your own leg.</p>;
    return null;
  }

  const saveDraft = (patch) => { if (!editing) store.set(draftKey, { player, pick, sign, odds, oddsAuto, sport, b, ...patch }); };
  const toType = () => {
    const bet = betFromPick(b);
    if (!pick.trim() && !betProblem(bet)) setPick(pickText(bet));
    if (LIVE_SPORTS[b.sport]) setSport(LIVE_SPORTS[b.sport].label);
    setMode('type');
  };

  async function submit(e) {
    e.preventDefault();
    if (!player) { setHint({ text: 'Choose whose leg this is.', err: true }); return; }
    let row;
    if (mode === 'pick') {
      const bet = betFromPick(b);
      const problem = betProblem(bet);
      if (problem) { setHint({ text: problem, err: true }); return; }
      if (!isAdmin && kickedOff(bet)) { setHint({ text: 'That game already started. Pick one that hasn’t.', err: true }); return; }
      row = { pick: pickText(bet), sport: LIVE_SPORTS[b.sport].label, bet };
    } else {
      if (!pick.trim()) { setHint({ text: 'Type the pick, like “Bills -3.5”.', err: true }); return; }
      row = { pick: pick.trim().slice(0, 80), sport };
      if (editing?.bet) row.bet = null; // was picked from a game; now typed
    }
    const parsed = parseOdds(odds, sign);
    if (parsed.error) { setHint({ text: parsed.error, err: true }); return; }
    setBusy(true);
    row.odds = parsed.odds;
    const save = (r) => (editing
      ? supabase.from('legs').update(r).eq('id', editing.id)
      : supabase.from('legs').insert({ ...r, week_id: week.id, league_id: week.league_id, player_id: player }));
    let { error } = await save(row);
    let untracked = false;
    if (error && 'bet' in row && /\bbet\b.*(column|schema cache)|column.*\bbet\b/i.test(error.message || '')) {
      // The database hasn't been updated for picked legs yet: save it as a typed leg.
      const { bet: _bet, ...plain } = row;
      ({ error } = await save(plain));
      untracked = !error;
    }
    setBusy(false);
    if (error) { setHint({ text: friendly(error), err: true }); return; }
    if (untracked) toast('Saved, but without live tracking until the commish runs the latest database update.');
    store.remove(draftKey);
    if (!untracked) toast(editing ? 'Leg updated.' : `Added ${pname(player)}’s leg.`);
    onDone();
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      {locked && <p className="hint">Picks are locked. As an admin you can still add or fix legs.</p>}
      {!editing && options.length > 1 && player === me && !choosing && (
        <p className="who-line">
          <span>For <b>{pname(me)} (you)</b></span>
          <button type="button" className="link" onClick={() => setChoosing(true)}>Change</button>
        </p>
      )}
      {!editing && options.length > 1 && (player !== me || choosing) && (
        <div className="field">
          <label htmlFor="f-player">Whose leg</label>
          <select id="f-player" value={player} onChange={(e) => { setPlayer(e.target.value); setChoosing(true); saveDraft({ player: e.target.value }); }}>
            {options.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === me ? ' (you)' : ''}</option>)}
          </select>
        </div>
      )}
      {mode === 'pick' ? (
        <BetPicker value={b} onTypeInstead={toType} hideStarted={!isAdmin}
          onChange={(nb, price) => {
            // A price from DraftKings' board fills the odds too. If the bet then moves
            // off the board (another line, another game), that price no longer applies.
            const patch = { b: nb };
            if (price != null) {
              Object.assign(patch, { sign: price > 0 ? '+' : '-', odds: String(Math.abs(price)), oddsAuto: true });
            } else if (oddsAuto) {
              Object.assign(patch, { odds: '', oddsAuto: false });
            }
            if ('odds' in patch) { setOdds(patch.odds); setOddsAuto(patch.oddsAuto); }
            if (patch.sign) setSign(patch.sign);
            setB(nb); saveDraft(patch); setHint({ text: price != null ? 'DraftKings’ price right now. Change it if yours is different.' : HINT, err: false });
          }} />
      ) : (
        <div className="field">
          <label htmlFor="f-pick">Pick</label>
          <input id="f-pick" maxLength={80} autoComplete="off" placeholder="Bills -3.5, Lamar 250+ pass yds" value={pick}
            onChange={(e) => { setPick(e.target.value); saveDraft({ pick: e.target.value }); setHint({ text: HINT, err: false }); }} />
          <button type="button" className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setMode('pick')}>
            Pick from this week{'’'}s games instead (tracks it live)
          </button>
        </div>
      )}
      <div className="field-row">
        <div className="field">
          <label htmlFor="f-odds">Odds</label>
          <div className="odds-in">
            <button type="button" aria-label={sign === '+' ? 'Plus odds, tap for minus' : 'Minus odds, tap for plus'}
              onClick={() => { const s = sign === '+' ? '-' : '+'; setSign(s); setOddsAuto(false); saveDraft({ sign: s, oddsAuto: false }); }}>{sign === '+' ? '+' : '−'}</button>
            <input id="f-odds" inputMode="numeric" autoComplete="off" placeholder="110" value={odds}
              onChange={(e) => {
                const v = e.target.value;
                if (v.startsWith('+')) setSign('+');
                else if (/^[-−]/.test(v)) setSign('-');
                setOdds(v); setOddsAuto(false); saveDraft({ odds: v, oddsAuto: false }); setHint({ text: HINT, err: false });
              }} />
          </div>
        </div>
        {mode === 'type' && (
          <div className="field">
            <label htmlFor="f-sport">Sport</label>
            <select id="f-sport" value={sport} onChange={(e) => { setSport(e.target.value); saveDraft({ sport: e.target.value }); }}>
              {SPORTS.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
        )}
      </div>
      <p className={`hint${hint.err ? ' err' : ''}`} role={hint.err ? 'alert' : undefined}>{hint.text}</p>
      <div className="btns">
        <button className="btn primary big" style={{ flex: 1 }} type="submit" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add leg'}</button>
        {editing && <button className="btn" type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
