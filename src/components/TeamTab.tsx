import React, { useEffect, useState } from 'react';
import { KeyRound, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { apiFetch, ApiClientError } from '../lib/api.ts';
import { normalizeMobile, sanitizePastedPin } from '../shared/money.ts';
import type { UserDTO, UserRole } from '../shared/types.ts';

interface TeamTabProps {
  currentUserId: string;
}

export default function TeamTab({ currentUserId }: TeamTabProps) {
  const { t, formatError } = useI18n();
  const [team, setTeam] = useState<UserDTO[]>([]);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState<UserRole>('cashier');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tempPinAlert, setTempPinAlert] = useState<string | null>(null);

  const loadTeam = async () => {
    try {
      const res = await apiFetch<{ team: UserDTO[] }>('/api/team');
      setTeam(res.team);
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
    }
  };

  useEffect(() => {
    void loadTeam();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setTempPinAlert(null);
    const cleanMobile = normalizeMobile(mobile);
    if (!name.trim() || !/^\d{10}$/.test(cleanMobile)) {
      setErrorMsg(t.errors.ERR_INVALID_INPUT);
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setErrorMsg(t.errors.ERR_INVALID_PIN);
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/api/team', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), mobile: cleanMobile, pin, role }),
      });
      setName('');
      setMobile('');
      setPin('');
      setRole('cashier');
      await loadTeam();
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INTERNAL);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (
    member: UserDTO,
    patch: { role?: UserRole; active?: boolean; resetPin?: boolean },
  ) => {
    setErrorMsg(null);
    setTempPinAlert(null);
    try {
      const res = await apiFetch<{ member: UserDTO; tempPin?: string }>(
        `/api/team/${member.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(patch),
        },
      );
      if (res.tempPin) {
        setTempPinAlert(
          t.team.tempPinNotice
            .replace('{name}', member.name)
            .replace('{pin}', res.tempPin),
        );
      }
      await loadTeam();
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
    }
  };

  const handleRemove = async (id: string) => {
    setErrorMsg(null);
    setTempPinAlert(null);
    try {
      await apiFetch(`/api/team/${id}`, { method: 'DELETE' });
      await loadTeam();
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold tracking-tight">{t.team.title}</h1>

      {tempPinAlert && (
        <div
          role="status"
          data-testid="team-temp-pin"
          className="rounded-xl border border-teal-300 bg-teal-50 p-4 text-sm font-semibold text-teal-950 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200"
        >
          {tempPinAlert}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
        >
          {errorMsg}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display mb-4 text-base font-semibold">{t.team.addMember}</h2>
        <form onSubmit={handleAdd} className="grid grid-cols-1 gap-3 sm:grid-cols-5 sm:items-end">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.common.name}
            </label>
            <input
              type="text"
              data-testid="team-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.common.mobile}
            </label>
            <input
              type="tel"
              inputMode="numeric"
              data-testid="team-mobile"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.common.pin}
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              data-testid="team-pin"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              onPaste={(e) => {
                e.preventDefault();
                setPin(sanitizePastedPin(e.clipboardData.getData('text')));
              }}
              className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Role
            </label>
            <select
              data-testid="team-role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="cashier">{t.roles.cashier}</option>
              <option value="manager">{t.roles.manager}</option>
              <option value="admin">{t.roles.admin}</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={submitting}
            data-testid="team-submit"
            className="min-h-[44px] rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {submitting ? t.common.saving : t.common.add}
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        {team.length <= 1 && (
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">{t.team.empty}</p>
        )}
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {team.map((m) => {
            const isSelf = m.id === currentUserId;
            return (
              <div
                key={m.id}
                data-testid={`team-row-${m.mobile}`}
                className="flex flex-wrap items-center justify-between gap-3 py-3.5"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {m.name}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono-num">{m.mobile}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t.roles[m.role]}</span>
                    <span aria-hidden="true">·</span>
                    <span className={m.active ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}>
                      {m.active ? t.team.active : t.team.inactive}
                    </span>
                  </div>
                </div>

                {!isSelf && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={m.role}
                      onChange={(e) => handleUpdate(m, { role: e.target.value as UserRole })}
                      className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="cashier">{t.roles.cashier}</option>
                      <option value="manager">{t.roles.manager}</option>
                      <option value="admin">{t.roles.admin}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleUpdate(m, { active: !m.active })}
                      data-testid={`team-toggle-${m.mobile}`}
                      className="min-h-[44px] rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      {m.active ? t.team.deactivate : t.team.activate}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdate(m, { resetPin: true })}
                      data-testid={`team-reset-pin-${m.mobile}`}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>{t.team.resetPin}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(m.id)}
                      aria-label={t.common.delete}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:border-red-400 hover:text-red-700 dark:border-slate-700 dark:text-slate-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
