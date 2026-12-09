import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import { formatINR } from '../shared/money.ts';
import { enablePush } from '../lib/push.ts';

type Totals = { sales: number; profit: number; uncosted: number };
type Item = { id: string; nameEn: string; nameTa: string; cost: number | null; stock: number };
type Data = {
  today: Totals; month: Totals; items: Item[];
  ageing: { name: string; buckets: number[] }[];
  reorder: (Item & { daysLeft: number; suggest: number })[];
};

const EN = { title: 'Insights', today: 'Today', month: 'This month', sales: 'Sales', profit: 'Profit', uncosted: 'Sales without cost price', ageing: 'Credit ageing (days)', reorder: 'Reorder soon', days: 'days left', order: 'order', costs: 'Cost price per unit (₹)', none: 'Nothing to show' };
const TA: typeof EN = { title: 'வணிக நிலவரம்', today: 'இன்று', month: 'இந்த மாதம்', sales: 'விற்பனை', profit: 'லாபம்', uncosted: 'அடக்க விலை இல்லாத விற்பனை', ageing: 'கடன் நிலுவை (நாட்கள்)', reorder: 'விரைவில் வாங்க வேண்டியவை', days: 'நாட்கள் உள்ளன', order: 'ஆர்டர்', costs: 'ஒரு அலகின் அடக்க விலை (₹)', none: 'எதுவும் இல்லை' };

export default function InsightsPanel({ locale }: { locale: string }) {
  const t = locale === 'ta' ? TA : EN;
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(
    () => apiFetch<Data>('/api/insights').then(setData).catch((e) => setError(e instanceof Error ? e.message : String(e))),
    [],
  );
  useEffect(() => { void load(); }, [load]);
  const [pushStatus, setPushStatus] = useState('');
  const testPush = async () => {
    setPushStatus('…');
    try {
      const result = await enablePush();
      if (result !== 'granted') return setPushStatus(`Not enabled: ${result}`);
      const { sent } = await apiFetch<{ sent: number }>('/api/push/test', { method: 'POST' });
      setPushStatus(sent > 0 ? `Sent to ${sent} device(s)` : 'Server could not deliver');
    } catch (err) {
      setPushStatus(`Failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  if (!data) return <p className="mt-6 text-sm">{error ? `${t.title}: ${error}` : `${t.title}…`}</p>;
  const name = (i: Item) => (locale === 'ta' ? i.nameTa : i.nameEn);
  const save = async (id: string, value: string) => {
    if (value === '') return;
    await apiFetch(`/api/insights/cost/${id}`, { method: 'PUT', body: JSON.stringify({ costPaise: Math.round(Number(value) * 100) }) }).catch(() => undefined);
    await load();
  };
  const card = 'rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800';

  return (
    <section className="mt-6 space-y-3">
      <h2 className="text-lg font-semibold">{t.title}</h2>
      <button type="button" onClick={() => void testPush()} className="rounded-lg bg-teal-700 px-3 py-2 text-sm text-white">
        {locale === 'ta' ? 'அறிவிப்பைச் சோதிக்க' : 'Test notification'}
      </button>
      <p className="text-sm" role="status">{pushStatus}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {([[t.today, data.today], [t.month, data.month]] as const).map(([label, v]) => (
          <div key={label} className={card}>
            <p className="font-semibold">{label}</p>
            <p>{t.sales}: {formatINR(v.sales)}</p>
            <p>{t.profit}: {formatINR(v.profit)}</p>
            {v.uncosted > 0 && <p className="text-amber-700">{t.uncosted}: {formatINR(v.uncosted)}</p>}
          </div>
        ))}
        <div className={card}>
          <p className="font-semibold">{t.ageing}</p>
          {data.ageing.length === 0 && <p>{t.none}</p>}
          {data.ageing.slice(0, 10).map((a, n) => (
            <p key={n}>{a.name}: 0–7 {formatINR(a.buckets[0])} · 8–30 {formatINR(a.buckets[1])} · 30+ {formatINR(a.buckets[2])}</p>
          ))}
        </div>
        <div className={card}>
          <p className="font-semibold">{t.reorder}</p>
          {data.reorder.length === 0 && <p>{t.none}</p>}
          {data.reorder.map((i) => (
            <p key={i.id}>{name(i)}: {i.daysLeft} {t.days}, {t.order} {i.suggest}</p>
          ))}
        </div>
      </div>
      <details className={card}>
        <summary className="cursor-pointer font-semibold">{t.costs}</summary>
        {data.items.map((i) => (
          <label key={i.id} className="mt-2 flex items-center justify-between gap-3">
            <span>{name(i)}</span>
            <input type="number" min="0" step="0.01" inputMode="decimal"
              className="w-28 rounded border border-slate-300 px-2 py-1"
              defaultValue={i.cost === null ? '' : i.cost / 100}
              onBlur={(e) => void save(i.id, e.target.value)} />
          </label>
        ))}
      </details>
    </section>
  );
}
