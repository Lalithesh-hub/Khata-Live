import React, { useEffect, useState } from 'react';
import { Cloud, Download, Mic, RefreshCw, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useI18n } from '../i18n/index.tsx';
import { apiFetch, ApiClientError } from '../lib/api.ts';
import { auth, saveShopBackupToFirestore, signInCloudBackup } from '../lib/firebase.ts';
import { normalizeMobile } from '../shared/money.ts';
import type {
  PaymentIntegrationDTO,
  PaymentProvider,
  ShopCategory,
  ShopDTO,
  ShopSettingsDTO,
  VoiceIntegrationDTO,
  VoiceProvider,
} from '../shared/types.ts';

interface SettingsTabProps {
  shop: ShopDTO;
  shops: ShopDTO[];
  settings: ShopSettingsDTO;
  onSettingsUpdated: (settings: ShopSettingsDTO) => void;
  onShopSwitched: () => Promise<void>;
}

const MAX_QR_BYTES = 1024 * 1024;

export default function SettingsTab({
  shop,
  shops,
  settings,
  onSettingsUpdated,
  onShopSwitched,
}: SettingsTabProps) {
  const { t, formatError } = useI18n();
  const [whatsapp, setWhatsapp] = useState(settings.whatsapp);
  const [upiId, setUpiId] = useState(settings.upiId);
  const [supplierName, setSupplierName] = useState(settings.supplierName);
  const [supplierWhatsapp, setSupplierWhatsapp] = useState(settings.supplierWhatsapp);
  const [saving, setSaving] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Cloud backup & multi-shop
  const [cloudEmail, setCloudEmail] = useState<string | null>(auth.currentUser?.email || null);
  const [backingUp, setBackingUp] = useState(false);
  const [newShopName, setNewShopName] = useState('');
  const [newShopCategory, setNewShopCategory] = useState<ShopCategory>('grocery');

  // Voice Agent API configuration
  const [voiceInt, setVoiceInt] = useState<VoiceIntegrationDTO | null>(null);
  const [voiceProvider, setVoiceProvider] = useState<VoiceProvider>('gemini');
  const [voiceApiKey, setVoiceApiKey] = useState('');
  const [voiceAgentId, setVoiceAgentId] = useState('');
  const [voiceEndpoint, setVoiceEndpoint] = useState('');
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceStatusMsg, setVoiceStatusMsg] = useState<string | null>(null);

  // Payment / UPI Auto-Sync configuration
  const [payInt, setPayInt] = useState<PaymentIntegrationDTO | null>(null);
  const [payProvider, setPayProvider] = useState<PaymentProvider>('csv_import');
  const [payMerchantId, setPayMerchantId] = useState('');
  const [payEndpoint, setPayEndpoint] = useState('');
  const [payApiKey, setPayApiKey] = useState('');
  const [payApiSecret, setPayApiSecret] = useState('');
  const [payWebhookSecret, setPayWebhookSecret] = useState('');
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
  const [syncIntervalMinutes, setSyncIntervalMinutes] = useState(15);
  const [payBusy, setPayBusy] = useState(false);
  const [payStatusMsg, setPayStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const [vRes, pRes] = await Promise.all([
          apiFetch<{ integration: VoiceIntegrationDTO }>('/api/integrations/voice'),
          apiFetch<{ integration: PaymentIntegrationDTO }>('/api/integrations/payment'),
        ]);
        setVoiceInt(vRes.integration);
        setVoiceProvider(vRes.integration.provider);
        setVoiceAgentId(vRes.integration.agentId);
        setVoiceEndpoint(vRes.integration.apiEndpoint);

        setPayInt(pRes.integration);
        setPayProvider(pRes.integration.provider);
        setPayMerchantId(pRes.integration.merchantId);
        setPayEndpoint(pRes.integration.apiEndpoint);
        setAutoSyncEnabled(pRes.integration.autoSyncEnabled);
        setSyncIntervalMinutes(pRes.integration.syncIntervalMinutes);
      } catch {
        // Ignore on initial load if offline
      }
    })();
  }, [shop.id]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const res = await apiFetch<{ settings: ShopSettingsDTO }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          whatsapp: whatsapp.trim() ? normalizeMobile(whatsapp) : '',
          upiId: upiId.trim(),
          supplierName: supplierName.trim(),
          supplierWhatsapp: supplierWhatsapp.trim() ? normalizeMobile(supplierWhatsapp) : '',
        }),
      });
      onSettingsUpdated(res.settings);
      setSuccessMsg(t.settings.saved);
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INTERNAL);
    } finally {
      setSaving(false);
    }
  };

  const handleQrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMsg(t.errors.ERR_INVALID_FILE_TYPE);
      return;
    }
    if (file.size > MAX_QR_BYTES) {
      setErrorMsg(t.errors.ERR_FILE_TOO_LARGE);
      return;
    }

    setUploadingQr(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('read_error'));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch<{ qrUrl: string }>('/api/settings/qr', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      onSettingsUpdated({ ...settings, qrUrl: res.qrUrl });
      setSuccessMsg(t.settings.saved);
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INVALID_FILE_TYPE);
    } finally {
      setUploadingQr(false);
    }
  };

  const handleRemoveQr = async () => {
    setErrorMsg(null);
    try {
      await apiFetch('/api/settings/qr', { method: 'DELETE' });
      onSettingsUpdated({ ...settings, qrUrl: null });
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
    }
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMsg(t.errors.ERR_INVALID_FILE_TYPE);
      return;
    }
    if (file.size > MAX_QR_BYTES) {
      setErrorMsg(t.errors.ERR_FILE_TOO_LARGE);
      return;
    }

    setUploadingLogo(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('read_error'));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch<{ logoUrl: string }>('/api/settings/logo', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      onSettingsUpdated({ ...settings, logoUrl: res.logoUrl });
      setSuccessMsg(t.settings.saved);
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
      else setErrorMsg(t.errors.ERR_INVALID_FILE_TYPE);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    setErrorMsg(null);
    try {
      await apiFetch('/api/settings/logo', { method: 'DELETE' });
      onSettingsUpdated({ ...settings, logoUrl: null });
    } catch (err) {
      if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
    }
  };

  const handleCloudConnect = async () => {
    setErrorMsg(null);
    try {
      const cred = await signInCloudBackup();
      setCloudEmail(cred.user.email || 'Connected');
    } catch {
      setErrorMsg(t.errors.ERR_INTERNAL);
    }
  };

  const handleCloudBackup = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBackingUp(true);
    try {
      const exportData = await apiFetch<{
        items: unknown[];
        customers: unknown[];
        entries: unknown[];
      }>('/api/export');
      await saveShopBackupToFirestore({
        shopId: shop.id,
        shopName: shop.name,
        category: shop.category,
        itemCount: exportData.items.length,
        customerCount: exportData.customers.length,
        entryCount: exportData.entries.length,
        snapshotJson: JSON.stringify(exportData),
      });
      setSuccessMsg(t.settings.cloudBackupDone);
    } catch {
      setErrorMsg(t.errors.ERR_INTERNAL);
    } finally {
      setBackingUp(false);
    }
  };

  const handleSwitchShop = async (shopId: string) => {
    await apiFetch('/api/auth/switch-shop', {
      method: 'POST',
      body: JSON.stringify({ shopId }),
    });
    await onShopSwitched();
  };

  const handleCreateShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newShopName.trim().length < 2) return;
    await apiFetch('/api/shops', {
      method: 'POST',
      body: JSON.stringify({
        shopName: newShopName.trim(),
        category: newShopCategory,
        starterItems: [],
      }),
    });
    setNewShopName('');
    await onShopSwitched();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-bold tracking-tight">{t.settings.title}</h1>
        <a
          href="/api/export"
          download
          data-testid="export-backup-link"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Download className="h-4 w-4" />
          <span>{t.common.exportData}</span>
        </a>
      </div>

      {errorMsg && (
        <div
          role="alert"
          data-testid="settings-error"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
        >
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          data-testid="settings-saved"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          {successMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSaveSettings}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.settings.shopWhatsapp}
            </label>
            <input
              type="tel"
              inputMode="numeric"
              data-testid="settings-whatsapp"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.settings.upiId}
            </label>
            <input
              type="text"
              data-testid="settings-upi-id"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="shopname@bank"
              className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.settings.supplierName}
              </label>
              <input
                type="text"
                data-testid="settings-supplier-name"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.settings.supplierWhatsapp}
              </label>
              <input
                type="tel"
                inputMode="numeric"
                data-testid="settings-supplier-whatsapp"
                value={supplierWhatsapp}
                onChange={(e) => setSupplierWhatsapp(e.target.value)}
                className="font-mono-num min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            data-testid="settings-save-btn"
            className="min-h-[44px] rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {saving ? t.common.saving : t.common.save}
          </button>
        </form>

        <div className="space-y-6 lg:col-span-5">
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold">{t.settings.qrTitle}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.qrHint}</p>

            {settings.qrUrl && (
              <div className="rounded-lg border border-slate-200 bg-white p-3 text-center dark:border-slate-700">
                <img
                  src={settings.qrUrl}
                  loading="lazy"
                  decoding="async"
                  alt={t.settings.qrTitle}
                  data-testid="settings-qr-preview"
                  className="mx-auto h-40 w-40 object-contain"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-700 dark:hover:bg-teal-800">
                <Upload className="h-4 w-4" />
                <span>{uploadingQr ? t.common.loading : t.settings.uploadQr}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  data-testid="qr-file-input"
                  onChange={handleQrFileChange}
                  className="sr-only"
                />
              </label>
              {settings.qrUrl && (
                <button
                  type="button"
                  onClick={handleRemoveQr}
                  data-testid="qr-remove-btn"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-300 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>{t.settings.removeQr}</span>
                </button>
              )}
            </div>
          </section>

          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold">{t.settings.logoTitle}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.logoHint}</p>

            {settings.logoUrl && (
              <div className="rounded-lg border border-slate-200 bg-white p-3 text-center dark:border-slate-700">
                <img
                  src={settings.logoUrl}
                  loading="lazy"
                  decoding="async"
                  alt={t.settings.logoTitle}
                  data-testid="settings-logo-preview"
                  className="mx-auto h-24 w-24 rounded-lg object-contain"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-700 dark:hover:bg-teal-800">
                <Upload className="h-4 w-4" />
                <span>{uploadingLogo ? t.common.loading : t.settings.uploadLogo}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  data-testid="logo-file-input"
                  onChange={handleLogoFileChange}
                  className="sr-only"
                />
              </label>
              {settings.logoUrl && (
                <button
                  type="button"
                  onClick={handleRemoveLogo}
                  data-testid="logo-remove-btn"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-300 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>{t.settings.removeLogo}</span>
                </button>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Cloud Backup & Multi-Shop Owner View */}
      <section className="grid grid-cols-1 gap-6 rounded-xl border border-slate-200 bg-white p-5 lg:grid-cols-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-3">
          <h2 className="font-display text-base font-semibold">{t.settings.cloudBackupTitle}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {!cloudEmail ? (
              <button
                type="button"
                onClick={handleCloudConnect}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <Cloud className="h-4 w-4" />
                <span>{t.settings.cloudConnect}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={backingUp}
                onClick={handleCloudBackup}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <Cloud className="h-4 w-4" />
                <span>{backingUp ? t.common.saving : t.settings.cloudBackupNow}</span>
              </button>
            )}
          </div>

          {shops.length > 1 && (
            <div className="pt-2">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.settings.switchShopLabel}
              </label>
              <select
                value={shop.id}
                onChange={(e) => handleSwitchShop(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({t.categories[s.category]})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <form onSubmit={handleCreateShop} className="space-y-3">
          <h3 className="font-display text-sm font-semibold">{t.settings.addShopTitle}</h3>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={newShopName}
              onChange={(e) => setNewShopName(e.target.value)}
              placeholder={t.auth.shopName}
              className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <select
              value={newShopCategory}
              onChange={(e) => setNewShopCategory(e.target.value as ShopCategory)}
              className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="grocery">{t.categories.grocery}</option>
              <option value="tailoring">{t.categories.tailoring}</option>
              <option value="hardware">{t.categories.hardware}</option>
              <option value="pharmacy">{t.categories.pharmacy}</option>
              <option value="other">{t.categories.other}</option>
            </select>
            <button
              type="submit"
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {t.settings.createShopBtn}
            </button>
          </div>
        </form>
      </section>

      {/* Voice Assistant API Configuration */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Mic className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <h2 className="font-display text-base font-semibold">{t.settings.voiceTitle}</h2>
          </div>
          <span
            data-testid="voice-connection-status"
            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              voiceInt?.connectionStatus === 'connected'
                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : voiceInt?.connectionStatus === 'invalid_key'
                  ? 'bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {voiceInt?.connectionStatus === 'connected'
              ? t.settings.statusConnected
              : voiceInt?.connectionStatus === 'invalid_key'
                ? t.settings.statusInvalidKey
                : t.settings.statusDisconnected}
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400">{t.settings.voiceHint}</p>
        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
          {t.settings.voiceEnvHint}
        </p>

        {voiceStatusMsg && (
          <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900 dark:border-teal-900/60 dark:bg-teal-950/40 dark:text-teal-200">
            {voiceStatusMsg}
          </div>
        )}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setVoiceBusy(true);
            setVoiceStatusMsg(null);
            try {
              const res = await apiFetch<{ integration: VoiceIntegrationDTO }>('/api/integrations/voice', {
                method: 'PUT',
                body: JSON.stringify({
                  provider: voiceProvider,
                  ...(voiceApiKey.trim() ? { apiKey: voiceApiKey.trim() } : {}),
                  agentId: voiceAgentId.trim(),
                  apiEndpoint: voiceEndpoint.trim(),
                }),
              });
              setVoiceInt(res.integration);
              setVoiceApiKey('');
              setVoiceStatusMsg(t.settings.saved);
            } catch (err) {
              if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
            } finally {
              setVoiceBusy(false);
            }
          }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.settings.voiceProvider}
            </label>
            <select
              value={voiceProvider}
              onChange={(e) => setVoiceProvider(e.target.value as VoiceProvider)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI</option>
              <option value="custom">Custom OpenAI-Compatible</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.settings.voiceApiKey}{' '}
              {voiceInt?.keyHint && (
                <span className="font-mono text-[11px] text-teal-700 dark:text-teal-300">
                  ({voiceInt.keyHint})
                </span>
              )}
            </label>
            <input
              type="password"
              value={voiceApiKey}
              onChange={(e) => setVoiceApiKey(e.target.value)}
              placeholder={voiceInt?.hasApiKey ? '•••••••••••• (leave blank to keep)' : 'AIza... / sk-...'}
              data-testid="voice-api-key-input"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.settings.voiceAgentId}
            </label>
            <input
              type="text"
              value={voiceAgentId}
              onChange={(e) => setVoiceAgentId(e.target.value)}
              placeholder="gemini-4-hydrogen / gpt-4o-mini"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.settings.voiceEndpoint}
            </label>
            <input
              type="url"
              value={voiceEndpoint}
              onChange={(e) => setVoiceEndpoint(e.target.value)}
              placeholder="https://api.openai.com/v1/chat/completions"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <button
              type="submit"
              disabled={voiceBusy}
              data-testid="save-voice-config-btn"
              className="min-h-[44px] rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {t.common.save}
            </button>
            <button
              type="button"
              disabled={voiceBusy}
              data-testid="test-voice-config-btn"
              onClick={async () => {
                setVoiceBusy(true);
                setVoiceStatusMsg(null);
                try {
                  const res = await apiFetch<{
                    ok: boolean;
                    detail: string | null;
                    integration: VoiceIntegrationDTO;
                  }>('/api/integrations/voice/test', {
                    method: 'POST',
                    body: JSON.stringify({
                      provider: voiceProvider,
                      ...(voiceApiKey.trim() ? { apiKey: voiceApiKey.trim() } : {}),
                      apiEndpoint: voiceEndpoint.trim(),
                    }),
                  });
                  setVoiceInt(res.integration);
                  setVoiceStatusMsg(res.ok ? t.settings.statusConnected : res.detail || t.settings.statusInvalidKey);
                } catch (err) {
                  if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
                } finally {
                  setVoiceBusy(false);
                }
              }}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              {t.settings.testConnection}
            </button>
            {voiceInt?.hasApiKey && (
              <button
                type="button"
                disabled={voiceBusy}
                onClick={async () => {
                  setVoiceBusy(true);
                  try {
                    const res = await apiFetch<{ integration: VoiceIntegrationDTO }>('/api/integrations/voice', {
                      method: 'DELETE',
                    });
                    setVoiceInt(res.integration);
                    setVoiceApiKey('');
                    setVoiceStatusMsg(t.settings.statusDisconnected);
                  } finally {
                    setVoiceBusy(false);
                  }
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-300 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300"
              >
                <Trash2 className="h-4 w-4" />
                <span>{t.settings.removeConfig}</span>
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Google Pay & UPI Automatic Sales Tracking */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <h2 className="font-display text-base font-semibold">{t.settings.upiSyncTitle}</h2>
          </div>
          <span
            data-testid="payment-connection-status"
            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              payInt?.connectionStatus === 'connected'
                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : payInt?.connectionStatus === 'unsupported_direct'
                  ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  : payInt?.connectionStatus === 'invalid_key'
                    ? 'bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {payInt?.connectionStatus === 'connected'
              ? t.settings.statusConnected
              : payInt?.connectionStatus === 'unsupported_direct'
                ? t.settings.statusUnsupportedDirect
                : payInt?.connectionStatus === 'invalid_key'
                  ? t.settings.statusInvalidKey
                  : t.settings.statusDisconnected}
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400">{t.settings.upiSyncHint}</p>
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          {t.settings.gpayLimitationNote}
        </div>

        {payStatusMsg && (
          <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900 dark:border-teal-900/60 dark:bg-teal-950/40 dark:text-teal-200">
            {payStatusMsg}
          </div>
        )}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setPayBusy(true);
            setPayStatusMsg(null);
            try {
              const res = await apiFetch<{ integration: PaymentIntegrationDTO }>('/api/integrations/payment', {
                method: 'PUT',
                body: JSON.stringify({
                  provider: payProvider,
                  merchantId: payMerchantId.trim(),
                  apiEndpoint: payEndpoint.trim(),
                  ...(payApiKey.trim() ? { apiKey: payApiKey.trim() } : {}),
                  ...(payApiSecret.trim() ? { apiSecret: payApiSecret.trim() } : {}),
                  ...(payWebhookSecret.trim() ? { webhookSecret: payWebhookSecret.trim() } : {}),
                  autoSyncEnabled,
                  syncIntervalMinutes,
                }),
              });
              setPayInt(res.integration);
              setPayApiKey('');
              setPayApiSecret('');
              setPayWebhookSecret('');
              setPayStatusMsg(t.settings.saved);
            } catch (err) {
              if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
            } finally {
              setPayBusy(false);
            }
          }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.settings.paymentProvider}
            </label>
            <select
              value={payProvider}
              onChange={(e) => setPayProvider(e.target.value as PaymentProvider)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="csv_import">Google Pay / Bank CSV Statement Import</option>
              <option value="razorpay">Razorpay UPI & Payments API</option>
              <option value="upi_gateway">Custom UPI Payment Gateway API</option>
              <option value="google_pay_business">Google Pay for Business (Direct Check)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.settings.merchantId}
            </label>
            <input
              type="text"
              value={payMerchantId}
              onChange={(e) => setPayMerchantId(e.target.value)}
              placeholder="BCR2DN4..."
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          {(payProvider === 'razorpay' || payProvider === 'upi_gateway') && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t.settings.voiceApiKey}{' '}
                  {payInt?.keyHint && <span className="font-mono text-[11px]">({payInt.keyHint})</span>}
                </label>
                <input
                  type="password"
                  value={payApiKey}
                  onChange={(e) => setPayApiKey(e.target.value)}
                  placeholder="rzp_live_..."
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t.settings.apiSecret}
                </label>
                <input
                  type="password"
                  value={payApiSecret}
                  onChange={(e) => setPayApiSecret(e.target.value)}
                  placeholder={payInt?.hasApiSecret ? '•••••••• (saved)' : 'Secret'}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t.settings.webhookSecret}
                </label>
                <input
                  type="password"
                  value={payWebhookSecret}
                  onChange={(e) => setPayWebhookSecret(e.target.value)}
                  placeholder={payInt?.hasWebhookSecret ? '•••••••• (saved)' : 'Webhook secret'}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              {payProvider === 'upi_gateway' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t.settings.voiceEndpoint}
                  </label>
                  <input
                    type="url"
                    value={payEndpoint}
                    onChange={(e) => setPayEndpoint(e.target.value)}
                    placeholder="https://gateway.example.com/v1/transactions"
                    className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              )}
            </>
          )}

          <div className="sm:col-span-2">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.settings.webhookUrlLabel}
            </div>
            <code className="mt-1 block overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {`${typeof window !== 'undefined' ? window.location.origin : ''}/api/webhooks/upi/${shop.id}`}
            </code>
          </div>

          <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={autoSyncEnabled}
                onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <span>{t.settings.autoSyncLabel}</span>
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-600 dark:text-slate-400">
                {t.settings.syncIntervalLabel}:
              </span>
              <input
                type="number"
                min={1}
                max={1440}
                value={syncIntervalMinutes}
                onChange={(e) => setSyncIntervalMinutes(Math.max(1, Number(e.target.value) || 15))}
                className="min-h-[36px] w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t.settings.lastSynced}: {payInt?.lastSyncAt ? payInt.lastSyncAt.slice(0, 19).replace('T', ' ') : t.settings.neverSynced}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <button
              type="submit"
              disabled={payBusy}
              data-testid="save-payment-config-btn"
              className="min-h-[44px] rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {t.common.save}
            </button>
            <button
              type="button"
              disabled={payBusy}
              onClick={async () => {
                setPayBusy(true);
                setPayStatusMsg(null);
                try {
                  const res = await apiFetch<{
                    ok: boolean;
                    detail: string | null;
                    integration: PaymentIntegrationDTO;
                  }>('/api/integrations/payment/test', { method: 'POST' });
                  setPayInt(res.integration);
                  setPayStatusMsg(res.ok ? t.settings.statusConnected : res.detail || t.settings.statusInvalidKey);
                } catch (err) {
                  if (err instanceof ApiClientError) setErrorMsg(formatError(err.code));
                } finally {
                  setPayBusy(false);
                }
              }}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              {t.settings.testConnection}
            </button>
            <button
              type="button"
              disabled={payBusy}
              onClick={async () => {
                setPayBusy(true);
                setPayStatusMsg(null);
                try {
                  const res = await apiFetch<{
                    inserted: number;
                    duplicatesSkipped: number;
                    successfulUpiCount: number;
                    integration: PaymentIntegrationDTO;
                  }>('/api/integrations/payment/sync', { method: 'POST' });
                  setPayInt(res.integration);
                  setPayStatusMsg(
                    t.transactions.importResult
                      .replace('{inserted}', String(res.inserted))
                      .replace('{successful}', String(res.successfulUpiCount))
                      .replace('{duplicates}', String(res.duplicatesSkipped)),
                  );
                } catch (err) {
                  if (err instanceof ApiClientError) {
                    const detail = typeof err.extra?.detail === 'string' ? err.extra.detail : '';
                    setPayStatusMsg(detail || formatError(err.code));
                  }
                } finally {
                  setPayBusy(false);
                }
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t.settings.syncNowBtn}</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
