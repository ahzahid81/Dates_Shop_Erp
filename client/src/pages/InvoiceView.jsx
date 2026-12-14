import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CreditCard, Download, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { formatMoney, formatNumber } from '../lib/format';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import { PageLoader } from '../components/States';

export default function InvoiceView() {
  const { id } = useParams();
  const { isAdmin } = useAuth();
  const { t } = useI18n();
  const [sale, setSale] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [payment, setPayment] = useState({ open: false, amount: '', method: 'cash', saving: false });
  const documentRef = useRef(null);

  const load = async () => {
    try {
      const { data } = await api.get(`/sales/${id}`);
      setSale(data.sale);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    document.body.classList.add('print-pos-receipt');
    return () => document.body.classList.remove('print-pos-receipt');
  }, []);

  const handleDownload = async () => {
    if (!documentRef.current || !sale) return;
    setDownloading(true);
    try {
      const { default: html2pdf } = await import('html2pdf.js');
      const el = documentRef.current;
      const rect = el.getBoundingClientRect();
      const pxToMm = 25.4 / 96;
      const heightMm = Math.max(rect.height * pxToMm, 1);
      await html2pdf()
        .set({
          margin: 0,
          filename: `${sale.invoiceNo}.pdf`,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', scrollY: 0, width: Math.ceil(rect.width), height: Math.ceil(rect.height) },
          jsPDF: { unit: 'mm', format: [72, heightMm], orientation: 'portrait' },
          pagebreak: { mode: ['avoid-all'] },
        })
        .from(el)
        .save();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    if (!sale) return;
    const esc = (v) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const customer = sale.customer?.name?.trim();
    const itemsHtml = sale.items
      .map(
        (item) => `
        <div class="item">
          <div class="name">${esc(item.name)}</div>
          <div class="row">
            <span>${esc(formatNumber(item.quantity))} x ${esc(formatMoney(item.unitPrice, false))}</span>
            <span>${esc(formatMoney(item.lineTotal, false))}</span>
          </div>
        </div>`
      )
      .join('');

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '0';
    iframe.style.top = '0';
    iframe.style.width = '72mm';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      window.print();
      return;
    }
    doc.open();
    doc.write(`<!doctype html><html><head><meta charset="utf-8" />
      <style>
        @page { size: 72mm 10mm; margin: 0; }
        html, body { margin: 0; padding: 0; background: #fff; color: #000; width: 72mm; height: auto; }
        body { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; line-height: 1.3; text-align: center; }
        * { box-sizing: border-box; }
        .receipt { width: 72mm; padding: 1.5mm 1mm; margin: 0 auto; }
        .row { display: flex; justify-content: space-between; gap: 4px; text-align: left; }
        .row span:last-child { text-align: right; white-space: nowrap; }
        .name { font-weight: 600; word-break: break-word; text-align: center; }
        .item { padding: 1mm 0; border-bottom: 1px dashed #999; }
        .item:last-child { border-bottom: 0; }
        .total { margin-top: 1.5mm; border-top: 1px dashed #000; padding-top: 1.5mm; font-weight: 700; font-size: 12px; display: flex; justify-content: space-between; }
        .customer { margin-bottom: 1.5mm; border-bottom: 1px dashed #000; padding-bottom: 1.5mm; font-weight: 700; }
      </style>
    </head><body><div class="receipt" id="receipt">
      ${customer ? `<div class="customer">Customer: ${esc(customer)}</div>` : ''}
      ${itemsHtml}
      <div class="total"><span>Total</span><span>${esc(formatMoney(sale.total, false))}</span></div>
    </div></body></html>`);
    doc.close();

    const win = iframe.contentWindow;
    const cleanup = () => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    };

    const doPrint = () => {
      try {
        const receipt = doc.getElementById('receipt');
        const pxToMm = 25.4 / 96;
        const heightPx = Math.ceil((receipt?.getBoundingClientRect().height || doc.body.getBoundingClientRect().height) + 1);
        const heightMm = Math.max(heightPx * pxToMm, 1);
        const style = doc.createElement('style');
        style.textContent = `@page { size: 72mm ${heightMm.toFixed(2)}mm; margin: 0; } html, body { height: ${heightMm.toFixed(2)}mm !important; overflow: hidden !important; }`;
        doc.head.appendChild(style);
        iframe.style.height = `${heightPx}px`;
      } catch (_) {
        // fall back to auto-sized content
      }
      win?.focus();
      win?.print();
      setTimeout(cleanup, 1000);
    };

    win?.addEventListener('afterprint', cleanup, { once: true });
    setTimeout(doPrint, 150);
  };

  const handlePayment = async () => {
    setPayment((prev) => ({ ...prev, saving: true }));
    try {
      await api.post(`/sales/${id}/payments`, {
        amount: Number(payment.amount),
        paymentMethod: payment.method,
      });
      toast.success(t('sales.paymentCollected'));
      setPayment({ open: false, amount: '', method: 'cash', saving: false });
      load();
    } catch (error) {
      toast.error(getErrorMessage(error));
      setPayment((prev) => ({ ...prev, saving: false }));
    }
  };

  if (loading) return <PageLoader />;
  if (!sale) return null;

  const hasCustomer = Boolean(sale.customer?.name?.trim());

  return (
    <div>
      <div className="no-print">
        <PageHeader
          title={`${t('invoices.invoice')} ${sale.invoiceNo}`}
          subtitle={sale.customer?.name}
          actions={
            <>
              <Link to={isAdmin ? '/invoices' : '/employee'} className="btn-secondary">
                <ArrowLeft className="h-4 w-4" />
                {isAdmin ? t('invoices.backToInvoices') : t('common.back')}
              </Link>
              {isAdmin && sale.dueAmount > 0 && sale.status === 'completed' && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setPayment({ open: true, amount: sale.dueAmount, method: 'cash', saving: false })}
                >
                  <CreditCard className="h-4 w-4" />
                  {t('sales.collectPayment')}
                </button>
              )}
              <button type="button" className="btn-secondary" onClick={handlePrint}>
                <Printer className="h-4 w-4" />
                {t('invoices.print')}
              </button>
              <button type="button" className="btn-primary" onClick={handleDownload} disabled={downloading}>
                <Download className="h-4 w-4" />
                {downloading ? t('common.loading') : t('invoices.downloadPdf')}
              </button>
            </>
          }
        />
      </div>

      {sale.status === 'void' && (
        <div className="no-print mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
          {t('sales.statusVoid')}
        </div>
      )}

      <div
        ref={documentRef}
        className="print-area pos-receipt mx-auto w-[72mm] max-w-[72mm] bg-white text-black text-center"
      >
        <div className="px-1 py-2 font-mono text-[12px] leading-5">
          {hasCustomer && (
            <div className="mb-2 border-b border-dashed border-black pb-2">
              <p className="font-bold">Customer: {sale.customer.name}</p>
            </div>
          )}

          <div className="space-y-1">
            {sale.items.map((item, index) => (
              <div key={item._id || index} className="border-b border-dashed border-slate-300 pb-1 last:border-0">
                <p className="break-words font-semibold">{item.name}</p>
                <div className="flex justify-between gap-2">
                  <span>
                    {formatNumber(item.quantity)} x {formatMoney(item.unitPrice, false)}
                  </span>
                  <span className="font-semibold">{formatMoney(item.lineTotal, false)}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-2 border-t border-dashed border-black pt-2">
            <div className="flex justify-between text-[13px] font-bold">
              <span>Total</span>
              <span>{formatMoney(sale.total, false)}</span>
            </div>
          </div>
        </div>
      </div>

      <Modal
        open={payment.open}
        onClose={() => setPayment({ open: false, amount: '', method: 'cash', saving: false })}
        title={t('sales.collectPayment')}
        subtitle={sale.invoiceNo}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setPayment({ open: false, amount: '', method: 'cash', saving: false })}
            >
              {t('common.cancel')}
            </button>
            <button type="button" className="btn-primary" onClick={handlePayment} disabled={payment.saving}>
              {payment.saving ? t('common.saving') : t('common.save')}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-sm">
            <span className="text-slate-500">{t('invoices.due')}</span>
            <span className="font-bold text-rose-600">{formatMoney(sale.dueAmount)}</span>
          </div>
          <div>
            <label className="label">{t('common.amount')}</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              max={sale.dueAmount}
              className="input"
              value={payment.amount}
              onChange={(e) => setPayment((prev) => ({ ...prev, amount: e.target.value }))}
            />
          </div>
          <div>
            <label className="label">{t('common.method')}</label>
            <div className="input flex items-center font-semibold text-slate-600">Cash</div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
