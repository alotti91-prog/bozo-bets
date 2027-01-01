import { useState } from 'react';
import { supabase } from '../../lib/supabase.js';
import { toast } from '../../lib/ui.js';
import { parsePayout } from '../../lib/odds.js';

// Admins only, after a hit: the payout the book actually paid, if it differs from the math.
export default function PayoutForm({ week, projected, act }) {
  const [v, setV] = useState(week.actual_payout == null ? '' : Number(week.actual_payout).toFixed(2));
  async function save(e) {
    e.preventDefault();
    const { value, error } = parsePayout(v);
    if (error) { toast(error); return; }
    act(supabase.from('weeks').update({ actual_payout: value }).eq('id', week.id), value == null ? 'Using the calculated payout.' : 'Payout saved.');
  }
  return (
    <form className="card stack" onSubmit={save}>
      <div className="field">
        <label htmlFor="ov">Actual payout, if the book paid a different amount</label>
        <div className="ov-row">
          <input id="ov" inputMode="decimal" autoComplete="off" placeholder={projected.toFixed(2)} value={v} onChange={(e) => setV(e.target.value)} />
          <button className="btn small" type="submit">Save payout</button>
        </div>
      </div>
      <p className="hint">Leave blank to use the calculated payout. Odds sometimes move before the bet is placed.</p>
    </form>
  );
}
