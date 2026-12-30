import * as React from 'react';
import { Download, Printer, X } from 'lucide-react';
import type { ReportDoc } from '@/src/lib/types';
import { downloadReportDoc } from '@/src/lib/reports';
import { Button } from '@/src/components/ui/button';

interface ReportModalProps {
  doc: ReportDoc | null;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export function ReportModal({ doc, onClose, onNotify }: ReportModalProps) {
  React.useEffect(() => {
    if (!doc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [doc, onClose]);

  if (!doc) return null;

  const handlePrint = () => {
    document.body.classList.add('printing');
    try {
      window.print();
    } catch {
      onNotify('Printing is blocked in this view. Use Download report to print the file.');
    } finally {
      setTimeout(() => document.body.classList.remove('printing'), 500);
    }
  };

  return (
    <div
      id="print-report-portal"
      role="dialog"
      aria-modal="true"
      aria-label={doc.title}
      className="fixed inset-0 z-[60] bg-slate-900/55 backdrop-blur-[1px] overflow-y-auto p-4 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-w-[980px] mx-auto mb-3 flex flex-wrap items-center justify-end gap-2 no-print">
        <Button variant="outline" onClick={handlePrint} className="bg-white">
          <Printer className="w-4 h-4" />
          Print / save as PDF
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            downloadReportDoc(doc);
            onNotify('Report downloaded.');
          }}
          className="bg-white"
        >
          <Download className="w-4 h-4" />
          Download report
        </Button>
        <Button onClick={onClose}>
          <X className="w-4 h-4" />
          Close
        </Button>
      </div>
      <div
        className="max-w-[980px] mx-auto bg-white rounded-xl border border-slate-200 p-6 sm:p-8 shadow-2xl"
        dangerouslySetInnerHTML={{ __html: doc.html }}
      />
    </div>
  );
}
