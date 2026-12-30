import * as React from 'react';
import { FileSpreadsheet, Loader2, RefreshCw } from 'lucide-react';
import {
  allocationsApi,
  formatRoleBadge,
  type MyAllocationsResponse,
} from '@/src/services/allocationsApi';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Button } from '@/src/components/ui/button';

interface AllocatedWorkPanelProps {
  title?: string;
  description?: string;
  onOpenLead?: (leadId: string) => void;
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function AllocatedWorkPanel({
  title = 'Allocated Sheets & Records',
  description = 'Sheets and central records allocated directly to your account by Super Admin.',
  onOpenLead,
}: AllocatedWorkPanelProps) {
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [data, setData] = React.useState<MyAllocationsResponse | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await allocationsApi.getMyAllocations();
      setData(res);
    } catch (err) {
      setError((err as Error).message || 'Could not load allocated sheets.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileSpreadsheet className="w-4 h-4 text-[var(--color-brand)]" />
            {title}
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading && !data ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading your allocated sheets…
          </div>
        ) : error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        ) : !data || data.totalRecords === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
            No sheets or records have been allocated to your {formatRoleBadge(data?.role || '')} account yet.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {data.sheets.map((s) => (
                <div
                  key={s.sheetId || s.sheetName}
                  className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-slate-500">{s.sheetCode || 'DIRECT'}</span>
                    <span className="font-semibold text-emerald-700 tabular-nums">{s.recordCount} record(s)</span>
                  </div>
                  <div className="font-semibold text-slate-900 truncate">{s.sheetName}</div>
                  <div className="text-[11px] text-slate-500 truncate">
                    Product: {s.productName || '—'} · By {s.assignedByName || 'Super Admin'} · {fmtDate(s.latestAssignedAt)}
                  </div>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 max-h-72 overflow-y-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="text-left px-3 py-2 font-semibold">Central Lead ID</th>
                    <th className="text-left px-3 py-2 font-semibold">Record / Name</th>
                    <th className="text-left px-3 py-2 font-semibold">Product</th>
                    <th className="text-left px-3 py-2 font-semibold">Uploaded Sheet</th>
                    <th className="text-left px-3 py-2 font-semibold">Allocated On</th>
                    <th className="text-left px-3 py-2 font-semibold">Allocated By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.records.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-700">{r.leadToken || r.leadId}</td>
                      <td className="px-3 py-2">
                        {onOpenLead ? (
                          <button
                            type="button"
                            onClick={() => onOpenLead(r.leadId)}
                            className="font-medium text-[var(--color-brand)] hover:underline cursor-pointer text-left"
                          >
                            {r.leadName}
                          </button>
                        ) : (
                          <span className="font-medium text-slate-900">{r.leadName}</span>
                        )}
                        {r.leadInstitute && <div className="text-[11px] text-slate-500">{r.leadInstitute}</div>}
                      </td>
                      <td className="px-3 py-2 text-slate-700">{r.productName || '—'}</td>
                      <td className="px-3 py-2 text-slate-700">{r.sheetName || '—'}</td>
                      <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{fmtDate(r.assignedAt)}</td>
                      <td className="px-3 py-2 text-slate-600">{r.assignedByName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
