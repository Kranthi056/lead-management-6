import * as React from 'react';
import { Hash, Lock, Plus, X } from 'lucide-react';
import { STATUS_DEFS, type PageId } from '@/src/lib/config';
import type { AppSettings } from '@/src/lib/types';
import { ROLES, type UserRole } from '@/src/lib/roles';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { FieldLabel, Input } from '@/src/components/ui/input';
import { StatusBadge } from '@/src/components/ui/crm-badges';
import { ColumnManagementSection } from '@/src/components/settings/ColumnManagementSection';

interface SettingsPageProps {
  settings: AppSettings;
  role: UserRole;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onAssignTokens: () => Promise<number>;
  onColumnsChanged?: () => void;
  onNavigate: (page: PageId) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function SettingsPage({
  settings,
  role,
  onSaveSettings,
  onAssignTokens,
  onColumnsChanged,
  onNavigate,
  onNotify,
}: SettingsPageProps) {
  const isAdmin = ROLES[role].permissions.canManageSettings;
  const [gap, setGap] = React.useState(String(settings.followUpGapDays));
  const [drafts, setDrafts] = React.useState<Record<'sources' | 'products' | 'campaigns', string>>({
    sources: '',
    products: '',
    campaigns: '',
  });
  const [prefixDraft, setPrefixDraft] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    setGap(String(settings.followUpGapDays));
  }, [settings.followUpGapDays]);

  const handleSaveGap = async () => {
    const val = parseInt(gap, 10);
    if (!(val >= 0 && val <= 365)) {
      onNotify('Enter a number of days from 0 to 365.', 'error');
      return;
    }
    setBusy(true);
    try {
      await onSaveSettings({ ...settings, followUpGapDays: val });
      onNotify('Auto follow-up gap saved.');
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const addListItem = async (key: 'sources' | 'products' | 'campaigns') => {
    const val = drafts[key].trim();
    if (!val) return;
    if (settings[key].some((item) => item.trim().toLowerCase() === val.toLowerCase())) {
      onNotify('Already in the list.', 'error');
      return;
    }
    setBusy(true);
    try {
      await onSaveSettings({ ...settings, [key]: [...settings[key], val] });
      setDrafts((d) => ({ ...d, [key]: '' }));
      onNotify('Saved for the whole team.');
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeListItem = async (key: 'sources' | 'products' | 'campaigns', index: number) => {
    const nextList = settings[key].filter((_, i) => i !== index);
    setBusy(true);
    try {
      await onSaveSettings({ ...settings, [key]: nextList });
      onNotify('List updated.');
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const cleaningRules = settings.cleaningRules?.length
    ? settings.cleaningRules
    : ['p:', 'f:', 'tel:', 'mob:', 'ph:'];

  const addPrefixRule = async () => {
    let val = prefixDraft.trim().toLowerCase();
    if (!val) return;
    if (!val.endsWith(':')) val = `${val}:`;
    if (!/^[a-z0-9_]{1,12}:$/.test(val)) {
      onNotify('Enter a short prefix such as p:, f:, or tel: (letters, numbers, underscore).', 'error');
      return;
    }
    if (cleaningRules.includes(val)) {
      onNotify('Prefix rule already exists.', 'error');
      return;
    }
    setBusy(true);
    try {
      await onSaveSettings({ ...settings, cleaningRules: [...cleaningRules, val] });
      setPrefixDraft('');
      onNotify(`Added cleaning prefix "${val}".`);
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const removePrefixRule = async (index: number) => {
    if (cleaningRules.length <= 1) {
      onNotify('Keep at least one recognized cleaning prefix rule.', 'error');
      return;
    }
    setBusy(true);
    try {
      await onSaveSettings({
        ...settings,
        cleaningRules: cleaningRules.filter((_, i) => i !== index),
      });
      onNotify('Cleaning rules updated.');
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBackfillTokens = async () => {
    setBusy(true);
    try {
      const n = await onAssignTokens();
      onNotify(n > 0 ? `${n} leads numbered.` : 'Every lead already has a token number.');
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const listBlocks: Array<{ key: 'sources' | 'products' | 'campaigns'; title: string }> = [
    { key: 'sources', title: 'Lead sources' },
    { key: 'products', title: 'Products / applications' },
    { key: 'campaigns', title: 'Campaigns' },
  ];

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
        <p>
          These lists feed the drop-downs across the app. Executives are managed on the{' '}
          <button
            type="button"
            onClick={() => onNavigate('team')}
            className="text-[var(--color-brand)] font-semibold hover:underline cursor-pointer"
          >
            Team
          </button>{' '}
          page.
        </p>
        {!isAdmin && (
          <span className="inline-flex items-center gap-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
            <Lock className="w-3.5 h-3.5" />
            Only the super admin can change these settings.
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Auto follow-up gap</CardTitle>
            <CardDescription>
              The All leads table calculates an <b>Auto follow-up</b> date for every open lead: latest enquiry or contact date plus this many days. Turns red when today or overdue.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-end gap-2.5 flex-wrap">
              <FieldLabel className="w-[160px]">
                <span>Days after contact</span>
                <Input
                  type="number"
                  min={0}
                  max={365}
                  value={gap}
                  onChange={(e) => setGap(e.target.value)}
                  disabled={!isAdmin}
                  className="tabular-nums"
                />
              </FieldLabel>
              {isAdmin && (
                <Button onClick={handleSaveGap} disabled={busy}>
                  Save
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Token numbers</CardTitle>
            <CardDescription>
              Every lead receives a permanent token number (e.g. IAE-00001) when created. Use this to backfill any unnumbered leads, oldest enquiry first.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              onClick={handleBackfillTokens}
              disabled={!isAdmin || busy}
            >
              <Hash className="w-4 h-4" />
              Give token numbers to leads without one
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {listBlocks.map(({ key, title }) => (
          <Card key={key}>
            <CardHeader>
              <CardTitle>{title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {settings[key].map((item, i) => (
                  <span
                    key={`${item}-${i}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 pl-2.5 pr-1.5 py-1 text-xs font-medium text-slate-800"
                  >
                    {item}
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => removeListItem(key, i)}
                        aria-label={`Remove ${item}`}
                        className="text-slate-400 hover:text-red-600 cursor-pointer p-0.5 rounded"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              {isAdmin && (
                <div className="flex gap-2 pt-1">
                  <Input
                    value={drafts[key]}
                    onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addListItem(key);
                    }}
                    placeholder={`Add to ${title.toLowerCase()}…`}
                  />
                  <Button variant="outline" size="icon" onClick={() => addListItem(key)} disabled={busy}>
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Import data cleaning prefixes</CardTitle>
          <CardDescription>
            Recognized leading prefixes stripped automatically during Excel/CSV import processing (for example, <code>p: +91 9876543210</code> → <code>+91 9876543210</code>). Original uploaded files are always preserved untouched.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {cleaningRules.map((rule, i) => (
              <span
                key={`${rule}-${i}`}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 pl-2.5 pr-1.5 py-1 text-xs font-mono font-medium text-slate-800"
              >
                {rule}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => removePrefixRule(i)}
                    aria-label={`Remove ${rule}`}
                    className="text-slate-400 hover:text-red-600 cursor-pointer p-0.5 rounded"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
          {isAdmin && (
            <div className="flex gap-2 max-w-xs pt-1">
              <Input
                value={prefixDraft}
                onChange={(e) => setPrefixDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') addPrefixRule();
                }}
                placeholder="e.g. wa:"
                className="font-mono"
              />
              <Button variant="outline" size="icon" onClick={addPrefixRule} disabled={busy}>
                <Plus className="w-4 h-4" />
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <ColumnManagementSection
        isAdmin={isAdmin}
        onColumnsChanged={onColumnsChanged}
        onNotify={onNotify}
      />

      <Card>
        <CardHeader>
          <CardTitle>Status meanings</CardTitle>
          <CardDescription>Reference guide for pipeline stages and outcomes.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <tbody className="divide-y divide-slate-100">
                {STATUS_DEFS.map((s) => (
                  <tr key={s.name}>
                    <td className="px-5 py-2.5 w-[180px]">
                      <StatusBadge status={s.name} />
                    </td>
                    <td className="px-5 py-2.5 text-slate-600">{s.hint}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
