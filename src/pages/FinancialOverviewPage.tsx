import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  Calculator,
  ChevronDown,
  ChevronRight,
  Info,
  Loader2,
  Minus,
  Plus,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { formatINR, usePractice } from '../context/PracticeContext';
import { DonutBreakdownChart, InteractiveBarChart } from '../components/ui/DataCharts';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Client, FinancialSummaryRecord, FinancialYear } from '../types';

type PnLVerdict = 'Profit' | 'Loss' | 'Break-Even' | 'Insufficient Data';
type FuturePredictionLabel =
  | 'Predicted Profit'
  | 'Predicted Loss'
  | 'Break-Even / Uncertain'
  | 'Insufficient Data';

interface AiCompanyPrediction {
  clientId: string;
  clientName: string;
  currentVerdict: PnLVerdict;
  futurePrediction: FuturePredictionLabel;
  projectedNextQuarterNet: number;
  confidence: 'High' | 'Medium' | 'Low';
  trendSignal: string;
  keyDrivers: string[];
  recommendedAction: string;
}

interface AiForecastResponse {
  firmOutlookSummary: string;
  predictions: AiCompanyPrediction[];
}

interface MonthlyPoint {
  month: string;
  sortKey: number;
  revenue: number;
  expenses: number;
  net: number;
  recordIds: string[];
  docIds: string[];
}

interface CompanyPnLRow {
  client: Client;
  revenue: number;
  expenses: number;
  netProfit: number;
  marginPct: number | null;
  gst: number;
  invoices: number;
  recordCount: number;
  dataBasis: 'Finalized Ledger' | 'Includes Provisional Docs' | 'Provisional Invoice Vault' | 'No Financial Data';
  currentVerdict: PnLVerdict;
  monthlySeries: MonthlyPoint[];
  openAnomaliesCount: number;
  overdueTasksCount: number;
  baselinePrediction: FuturePredictionLabel;
  baselineProjectedQuarterNet: number;
  baselineConfidence: 'High' | 'Medium' | 'Low';
  baselineReason: string;
  baselineDrivers: string[];
  baselineRecommendation: string;
}

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

function parseMonthSortKey(label: string): number {
  const cleaned = label.trim().toLowerCase();
  const isoMatch = cleaned.match(/^(\d{4})-(\d{1,2})/);
  if (isoMatch) {
    return Number(isoMatch[1]) * 12 + (Number(isoMatch[2]) - 1);
  }
  const parts = cleaned.split(/[\s\-/,]+/);
  let monthNum = -1;
  let yearNum = 2026;
  for (const p of parts) {
    if (p in MONTH_INDEX) {
      monthNum = MONTH_INDEX[p];
    } else if (/^\d{4}$/.test(p)) {
      yearNum = Number(p);
    } else if (/^\d{2}$/.test(p)) {
      yearNum = 2000 + Number(p);
    }
  }
  if (monthNum >= 0) {
    return yearNum * 12 + monthNum;
  }
  return 0;
}

function formatSignedINR(amount: number): string {
  const rounded = Math.round(amount);
  if (rounded > 0) return `+${formatINR(rounded)}`;
  if (rounded < 0) return `-${formatINR(Math.abs(rounded))}`;
  return formatINR(0);
}

function computeBaselineForecast(params: {
  revenue: number;
  expenses: number;
  netProfit: number;
  monthlySeries: MonthlyPoint[];
  openAnomaliesCount: number;
  overdueTasksCount: number;
}): {
  prediction: FuturePredictionLabel;
  projectedQuarterNet: number;
  confidence: 'High' | 'Medium' | 'Low';
  reason: string;
  drivers: string[];
  recommendation: string;
} {
  const { revenue, expenses, netProfit, monthlySeries, openAnomaliesCount, overdueTasksCount } = params;

  if (revenue === 0 && expenses === 0) {
    return {
      prediction: 'Insufficient Data',
      projectedQuarterNet: 0,
      confidence: 'Low',
      reason: 'No revenue or expense records logged yet for the selected filters.',
      drivers: ['Record monthly sales/expenses or upload tax invoices via AI Scanner.'],
      recommendation: 'Log at least 1–2 months of revenue & expense figures to unlock P&L forecasting.',
    };
  }

  const drivers: string[] = [];
  const marginPct = revenue > 0 ? ((revenue - expenses) / revenue) * 100 : -100;

  let nextMonthlyNet = netProfit / Math.max(monthlySeries.length, 1);
  let slope = 0;

  if (monthlySeries.length >= 2) {
    const n = monthlySeries.length;
    const sumX = (n * (n - 1)) / 2;
    const sumX2 = ((n - 1) * n * (2 * n - 1)) / 6;
    const sumY = monthlySeries.reduce((s, p) => s + p.net, 0);
    const sumXY = monthlySeries.reduce((s, p, idx) => s + idx * p.net, 0);
    const denom = n * sumX2 - sumX * sumX;
    slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;

    const latestNet = monthlySeries[n - 1].net;
    const prevNet = monthlySeries[n - 2].net;
    const momDelta = latestNet - prevNet;

    // Blend latest run-rate with trend slope
    nextMonthlyNet = latestNet * 0.65 + (sumY / n + slope) * 0.35;

    if (momDelta > 0) {
      drivers.push(`Monthly net improved by ${formatSignedINR(momDelta)} in ${monthlySeries[n - 1].month}.`);
    } else if (momDelta < 0) {
      drivers.push(`Monthly net declined by ${formatINR(Math.abs(momDelta))} in ${monthlySeries[n - 1].month}.`);
    } else {
      drivers.push(`Monthly net held steady in ${monthlySeries[n - 1].month}.`);
    }
  } else {
    drivers.push(
      `Based on single-period margin of ${marginPct.toFixed(1)}% (${formatINR(revenue)} revenue vs ${formatINR(expenses)} expenses).`
    );
  }

  // Risk adjustment for unresolved financial anomalies / overdue filings (conservative penalty drag)
  const riskPenaltyFactor = Math.min(0.18, openAnomaliesCount * 0.04 + overdueTasksCount * 0.03);
  if (openAnomaliesCount > 0 || overdueTasksCount > 0) {
    drivers.push(
      `${openAnomaliesCount} open anomaly flag(s) and ${overdueTasksCount} overdue compliance filing(s) weigh on predictability.`
    );
    if (nextMonthlyNet > 0) {
      nextMonthlyNet = nextMonthlyNet * (1 - riskPenaltyFactor);
    } else {
      nextMonthlyNet = nextMonthlyNet * (1 + riskPenaltyFactor);
    }
  } else {
    drivers.push('Zero open financial anomalies or overdue statutory filings.');
  }

  // Project next quarter (3 periods)
  const projectedQuarterNet = Math.round(nextMonthlyNet * 3 + slope * 1.5);
  const tolerance = Math.max(5000, revenue * 0.02);

  let prediction: FuturePredictionLabel;
  if (projectedQuarterNet > tolerance) {
    prediction = 'Predicted Profit';
  } else if (projectedQuarterNet < -tolerance) {
    prediction = 'Predicted Loss';
  } else {
    prediction = 'Break-Even / Uncertain';
  }

  const confidence: 'High' | 'Medium' | 'Low' =
    monthlySeries.length >= 3 && openAnomaliesCount === 0
      ? 'High'
      : monthlySeries.length >= 2 || revenue > 0
      ? 'Medium'
      : 'Low';

  let reason: string;
  if (prediction === 'Predicted Profit') {
    reason =
      slope >= 0
        ? `Positive ${marginPct.toFixed(1)}% margin and steady/improving monthly trajectory indicate continued profitability.`
        : `Current margin cushion (${marginPct.toFixed(1)}%) keeps next quarter profitable despite slight recent softening.`;
  } else if (prediction === 'Predicted Loss') {
    reason =
      netProfit < 0
        ? `Expenses (${formatINR(expenses)}) exceed revenue (${formatINR(revenue)}) and current cost run-rate points to ongoing losses.`
        : `Downward monthly net slope (${formatSignedINR(slope)}/mo) indicates risk of slipping into loss next quarter.`;
  } else {
    reason = `Thin net margin (${marginPct.toFixed(1)}%) leaves next quarter near break-even with sensitivity to expense swings.`;
  }

  const recommendation =
    prediction === 'Predicted Loss'
      ? 'Review major expense categories, verify unclaimed GST ITC, and tighten receivables collection before quarter close.'
      : prediction === 'Break-Even / Uncertain'
      ? 'Monitor monthly expense-to-turnover ratio and clear open anomalies to protect operating margin.'
      : 'Maintain filing discipline and consider advance tax / working-capital optimization on projected surplus.';

  return {
    prediction,
    projectedQuarterNet,
    confidence,
    reason,
    drivers,
    recommendation,
  };
}

export const FinancialOverviewPage: React.FC = () => {
  const {
    financialRecords,
    clients,
    documents,
    anomalies,
    complianceTasks,
    selectedFY,
    settings,
    openClientProfile,
    setActiveSection,
    openCopilotWithPrompt,
    addFinancialRecord,
    deleteFinancialRecord,
    deleteAllFinancialRecords,
    deleteDocument,
    addToast,
  } = usePractice();

  const [clientFilter, setClientFilter] = useState('All');
  const [fyFilter, setFyFilter] = useState<FinancialYear | 'All'>(selectedFY);
  const [sourceFilter, setSourceFilter] = useState<string>('All');
  const [verdictFilter, setVerdictFilter] = useState<'All' | 'Profit' | 'Loss' | 'No Data'>('All');
  const [expandedClientId, setExpandedClientId] = useState<string | null>(null);
  const [clearAllOpen, setClearAllOpen] = useState(false);
  const [deleteMonthTarget, setDeleteMonthTarget] = useState<{
    clientName: string;
    month: string;
    recordIds: string[];
    docIds: string[];
  } | null>(null);

  // AI Forecast State
  const [isPredicting, setIsPredicting] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiModelUsed, setAiModelUsed] = useState<string | null>(null);
  const [aiPredictionsByClient, setAiPredictionsByClient] = useState<Record<string, AiCompanyPrediction>>({});

  // Quick Record Monthly Entry Modal State
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [entryClientId, setEntryClientId] = useState(clients[0]?.id || '');
  const [entryFY, setEntryFY] = useState<FinancialYear>(selectedFY);
  const [entryMonth, setEntryMonth] = useState('Dec 2026');
  const [entrySource, setEntrySource] = useState<FinancialSummaryRecord['sourceType']>(
    'Finalized Accounting Record'
  );
  const [entryRevenue, setEntryRevenue] = useState('');
  const [entryExpenses, setEntryExpenses] = useState('');
  const [entryGst, setEntryGst] = useState('');

  const filteredRecords = useMemo(() => {
    return financialRecords.filter((r) => {
      if (clientFilter !== 'All' && r.clientId !== clientFilter) return false;
      if (fyFilter !== 'All' && r.financialYear !== fyFilter) return false;
      if (sourceFilter !== 'All' && r.sourceType !== sourceFilter) return false;
      return true;
    });
  }, [financialRecords, clientFilter, fyFilter, sourceFilter]);

  const totals = useMemo(() => {
    return filteredRecords.reduce(
      (acc, r) => {
        acc.revenue += r.revenue;
        acc.expenses += r.expenses;
        acc.taxable += r.taxableValue;
        acc.cgst += r.cgst;
        acc.sgst += r.sgst;
        acc.igst += r.igst;
        acc.invoices += r.invoiceCount;
        return acc;
      },
      { revenue: 0, expenses: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, invoices: 0 }
    );
  }, [filteredRecords]);

  const monthlyChartData = useMemo(() => {
    const map = new Map<string, { revenue: number; expenses: number; sortKey: number }>();
    filteredRecords.forEach((r) => {
      const cur = map.get(r.month) || {
        revenue: 0,
        expenses: 0,
        sortKey: parseMonthSortKey(r.month),
      };
      cur.revenue += r.revenue;
      cur.expenses += r.expenses;
      map.set(r.month, cur);
    });
    return Array.from(map.entries())
      .sort((a, b) => a[1].sortKey - b[1].sortKey)
      .map(([month, v]) => ({
        label: month.replace(' 2026', '').replace(' 2025', '').replace(' 2027', ''),
        primary: v.revenue,
        secondary: v.expenses,
      }));
  }, [filteredRecords]);

  const companyPnLRows: CompanyPnLRow[] = useMemo(() => {
    const targetClients = clients.filter((c) => clientFilter === 'All' || c.id === clientFilter);

    return targetClients.map((client) => {
      const recs = filteredRecords.filter((r) => r.clientId === client.id);
      const monthMap = new Map<string, MonthlyPoint>();

      let revenue = 0;
      let expenses = 0;
      let gst = 0;
      let invoices = 0;
      let hasProvisional = false;
      let hasFinalized = false;

      recs.forEach((r) => {
        revenue += r.revenue;
        expenses += r.expenses;
        gst += r.cgst + r.sgst + r.igst;
        invoices += r.invoiceCount;
        if (r.sourceType.includes('Provisional')) hasProvisional = true;
        else hasFinalized = true;

        const existingMonth = monthMap.get(r.month) || {
          month: r.month,
          sortKey: parseMonthSortKey(r.month),
          revenue: 0,
          expenses: 0,
          net: 0,
          recordIds: [],
          docIds: [],
        };
        existingMonth.revenue += r.revenue;
        existingMonth.expenses += r.expenses;
        existingMonth.net = existingMonth.revenue - existingMonth.expenses;
        existingMonth.recordIds.push(r.id);
        monthMap.set(r.month, existingMonth);
      });

      let dataBasis: CompanyPnLRow['dataBasis'] = 'No Financial Data';
      if (recs.length > 0) {
        dataBasis = hasProvisional && !hasFinalized
          ? 'Includes Provisional Docs'
          : hasProvisional
          ? 'Includes Provisional Docs'
          : 'Finalized Ledger';
      } else if (sourceFilter !== 'Finalized Accounting Record') {
        // Fallback: derive provisional P&L from logged Sales/Purchase invoices in Document Vault
        const clientDocs = documents.filter(
          (d) =>
            d.clientId === client.id &&
            (fyFilter === 'All' || d.financialYear === fyFilter) &&
            d.extractedMetrics &&
            (d.category === 'Sales Invoices' || d.category === 'Purchase Invoices')
        );
        if (clientDocs.length > 0) {
          clientDocs.forEach((d) => {
            const val = d.extractedMetrics?.taxableValue ?? d.extractedMetrics?.totalAmount ?? 0;
            const docGst = d.extractedMetrics?.gstAmount ?? 0;
            const period = d.extractedMetrics?.period || 'Current Period';
            if (d.category === 'Sales Invoices') {
              revenue += val;
            } else {
              expenses += val;
            }
            gst += docGst;
            invoices += d.extractedMetrics?.invoiceCount ?? 1;

            const existingMonth = monthMap.get(period) || {
              month: period,
              sortKey: parseMonthSortKey(period),
              revenue: 0,
              expenses: 0,
              net: 0,
              recordIds: [],
              docIds: [],
            };
            if (d.category === 'Sales Invoices') existingMonth.revenue += val;
            else existingMonth.expenses += val;
            existingMonth.net = existingMonth.revenue - existingMonth.expenses;
            existingMonth.docIds.push(d.id);
            monthMap.set(period, existingMonth);
          });
          dataBasis = 'Provisional Invoice Vault';
        }
      }

      const netProfit = revenue - expenses;
      const marginPct = revenue > 0 ? Math.round((netProfit / revenue) * 1000) / 10 : null;
      const hasActivity = revenue > 0 || expenses > 0;
      const currentVerdict: PnLVerdict = !hasActivity
        ? 'Insufficient Data'
        : netProfit > 0
        ? 'Profit'
        : netProfit < 0
        ? 'Loss'
        : 'Break-Even';

      const monthlySeries = Array.from(monthMap.values()).sort((a, b) => a.sortKey - b.sortKey);

      const openAnomaliesCount = anomalies.filter(
        (a) => a.clientId === client.id && a.status !== 'Resolved' && a.status !== 'Dismissed'
      ).length;
      const overdueTasksCount = complianceTasks.filter(
        (t) => t.clientId === client.id && t.status === 'Overdue'
      ).length;

      const baseline = computeBaselineForecast({
        revenue,
        expenses,
        netProfit,
        monthlySeries,
        openAnomaliesCount,
        overdueTasksCount,
      });

      return {
        client,
        revenue,
        expenses,
        netProfit,
        marginPct,
        gst,
        invoices,
        recordCount: recs.length,
        dataBasis,
        currentVerdict,
        monthlySeries,
        openAnomaliesCount,
        overdueTasksCount,
        baselinePrediction: baseline.prediction,
        baselineProjectedQuarterNet: baseline.projectedQuarterNet,
        baselineConfidence: baseline.confidence,
        baselineReason: baseline.reason,
        baselineDrivers: baseline.drivers,
        baselineRecommendation: baseline.recommendation,
      };
    });
  }, [clients, clientFilter, filteredRecords, documents, sourceFilter, fyFilter, anomalies, complianceTasks]);

  const visibleRows = useMemo(() => {
    return companyPnLRows.filter((row) => {
      if (verdictFilter === 'Profit') return row.currentVerdict === 'Profit';
      if (verdictFilter === 'Loss') return row.currentVerdict === 'Loss';
      if (verdictFilter === 'No Data') return row.currentVerdict === 'Insufficient Data';
      return true;
    });
  }, [companyPnLRows, verdictFilter]);

  const pnlSummaryStats = useMemo(() => {
    let profitableCount = 0;
    let lossCount = 0;
    let breakEvenCount = 0;
    let noDataCount = 0;
    let futureProfitCount = 0;
    let futureLossCount = 0;

    companyPnLRows.forEach((row) => {
      if (row.currentVerdict === 'Profit') profitableCount++;
      else if (row.currentVerdict === 'Loss') lossCount++;
      else if (row.currentVerdict === 'Break-Even') breakEvenCount++;
      else noDataCount++;

      const aiPred = aiPredictionsByClient[row.client.id];
      const pred = aiPred?.futurePrediction || row.baselinePrediction;
      if (pred === 'Predicted Profit') futureProfitCount++;
      else if (pred === 'Predicted Loss') futureLossCount++;
    });

    const netFirm = totals.revenue - totals.expenses;
    const netMargin = totals.revenue > 0 ? Math.round((netFirm / totals.revenue) * 1000) / 10 : 0;

    return {
      profitableCount,
      lossCount,
      breakEvenCount,
      noDataCount,
      futureProfitCount,
      futureLossCount,
      netFirm,
      netMargin,
    };
  }, [companyPnLRows, aiPredictionsByClient, totals]);

  const fyComparison = useMemo(() => {
    const fy2627 = financialRecords
      .filter((r) => r.financialYear === 'FY 2026-27')
      .reduce((s, r) => s + (r.revenue - r.expenses), 0);
    const fy2526 = financialRecords
      .filter((r) => r.financialYear === 'FY 2025-26')
      .reduce((s, r) => s + (r.revenue - r.expenses), 0);
    return [
      { label: 'FY 2025-26 Net P&L', primary: fy2526 },
      { label: 'FY 2026-27 Net P&L', primary: fy2627 },
    ];
  }, [financialRecords]);

  const handleRunAiForecast = async () => {
    if (companyPnLRows.length === 0) {
      addToast('No companies found', 'Add at least one client first to run Profit/Loss prediction.', 'warning');
      return;
    }
    setIsPredicting(true);
    setAiError(null);

    try {
      const payloadCompanies = companyPnLRows.map((row) => ({
        clientId: row.client.id,
        clientName: row.client.name,
        entityType: row.client.type,
        revenue: row.revenue,
        expenses: row.expenses,
        netProfit: row.netProfit,
        marginPct: row.marginPct,
        gstTotal: row.gst,
        dataBasis: row.dataBasis,
        openAnomaliesCount: row.openAnomaliesCount,
        overdueTasksCount: row.overdueTasksCount,
        monthlySeries: row.monthlySeries.map((m) => ({
          month: m.month,
          revenue: m.revenue,
          expenses: m.expenses,
          netProfit: m.net,
        })),
      }));

      const res = await fetch('/api/financial/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          financialYear: fyFilter,
          companies: payloadCompanies,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to generate AI Profit/Loss prediction.');
      }

      const forecast = data.forecast as AiForecastResponse;
      const map: Record<string, AiCompanyPrediction> = {};
      (forecast.predictions || []).forEach((p) => {
        if (p.clientId) map[p.clientId] = p;
      });
      setAiPredictionsByClient(map);
      setAiSummary(forecast.firmOutlookSummary || null);
      setAiModelUsed(data.modelUsed || null);
      addToast(
        'AI Profit/Loss Forecast Ready',
        `Evaluated ${Object.keys(map).length} company projections using Gemini.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to run AI Profit/Loss forecast.';
      setAiError(msg);
      addToast('Forecast Error', msg, 'error');
    } finally {
      setIsPredicting(false);
    }
  };

  const handleSaveMonthlyEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const targetClient = clients.find((c) => c.id === entryClientId);
    if (!targetClient) {
      addToast('Select a company', 'Please choose a client before saving.', 'warning');
      return;
    }
    const rev = Number(entryRevenue || '0');
    const exp = Number(entryExpenses || '0');
    const totalGst = Number(entryGst || '0');
    if (Number.isNaN(rev) || Number.isNaN(exp) || Number.isNaN(totalGst) || (rev === 0 && exp === 0)) {
      addToast('Enter valid amounts', 'Please enter non-zero Revenue or Expenses.', 'warning');
      return;
    }

    const halfGst = Math.round((totalGst / 2) * 100) / 100;
    addFinancialRecord({
      clientId: targetClient.id,
      financialYear: entryFY,
      month: entryMonth.trim().slice(0, 40) || 'Dec 2026',
      sourceType: entrySource,
      revenue: rev,
      expenses: exp,
      taxableValue: Math.max(rev, exp),
      cgst: halfGst,
      sgst: totalGst - halfGst,
      igst: 0,
      invoiceCount: 1,
    });

    setEntryRevenue('');
    setEntryExpenses('');
    setEntryGst('');
    setAddModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-100 font-display">
            Company Profit / Loss &amp; Future Forecast
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Live per-company Profit/Loss statements and next-quarter profit/loss projections from Firestore records &amp; scanned invoices
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setEntryClientId(clientFilter !== 'All' ? clientFilter : clients[0]?.id || '');
              setAddModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-100 bg-[#101D36] hover:bg-[#172A4D] border border-[#243B68] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-sky-400" />
            Record Monthly P&amp;L
          </button>

          <button
            type="button"
            onClick={handleRunAiForecast}
            disabled={isPredicting || companyPnLRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            {isPredicting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {isPredicting ? 'Analyzing Companies...' : 'Run AI Future Profit/Loss Forecast'}
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('intelligence')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-200 bg-[#0E2240] hover:bg-[#14305A] border border-teal-500/40 rounded-lg transition-colors whitespace-nowrap"
          >
            <TrendingUp className="w-3.5 h-3.5 text-teal-400" />
            Anomalies &amp; Risk
          </button>

          {financialRecords.length > 0 && (
            <button
              type="button"
              onClick={() => setClearAllOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 rounded-lg transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All P&amp;L
            </button>
          )}
        </div>
      </div>

      {/* Distinction Banner */}
      <div className="bg-[#0B1426] border border-[#1E2E4E] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-300">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
          <span>
            Current Profit/Loss and Future Predictions are computed live from your company records and scanned invoices. Click any row to inspect the exact monthly history and arithmetic breakdown.
          </span>
        </div>
        {financialRecords.length === 0 && (
          <button
            type="button"
            onClick={() => {
              setEntryClientId(clientFilter !== 'All' ? clientFilter : clients[0]?.id || '');
              setAddModalOpen(true);
            }}
            className="px-3 py-1.5 text-[11px] font-semibold text-teal-200 bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/40 rounded-lg whitespace-nowrap shrink-0"
          >
            + Add First Monthly P&amp;L Entry
          </button>
        )}
      </div>

      {/* AI Outlook Banner (when Gemini forecast ran) */}
      {aiSummary && (
        <div className="bg-[#0C1D36] border border-teal-500/40 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-300">
              <Sparkles className="w-4 h-4 text-teal-400" />
              Gemini Portfolio Profit/Loss Outlook
            </div>
            {aiModelUsed && (
              <span className="text-[10px] font-mono text-slate-400">
                Engine: {aiModelUsed}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-200 leading-relaxed">{aiSummary}</p>
        </div>
      )}

      {aiError && (
        <div className="bg-rose-950/40 border border-rose-500/40 rounded-xl px-4 py-3 flex items-center gap-2 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{aiError}</span>
        </div>
      )}

      {/* Filters */}
      <div className="bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <select
          value={clientFilter}
          onChange={(e) => setClientFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-[#223559] rounded-lg bg-[#081020] text-slate-100 focus:outline-none focus:border-teal-500"
        >
          <option value="All">All Companies ({clients.length})</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={fyFilter}
          onChange={(e) => setFyFilter(e.target.value as FinancialYear | 'All')}
          className="px-3 py-2 text-xs border border-[#223559] rounded-lg bg-[#081020] text-slate-100 focus:outline-none focus:border-teal-500"
        >
          <option value="All">All Financial Years</option>
          {settings.availableFinancialYears.map((fy) => (
            <option key={fy}>{fy}</option>
          ))}
        </select>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-[#223559] rounded-lg bg-[#081020] text-slate-100 focus:outline-none focus:border-teal-500"
        >
          <option value="All">All Data Sources (Extracted + Finalized)</option>
          <option value="Finalized Accounting Record">Finalized Accounting Records Only</option>
          <option value="Document-Extracted (Provisional)">Document-Extracted (Provisional) Only</option>
        </select>

        <select
          value={verdictFilter}
          onChange={(e) => setVerdictFilter(e.target.value as 'All' | 'Profit' | 'Loss' | 'No Data')}
          className="px-3 py-2 text-xs border border-[#223559] rounded-lg bg-[#081020] text-slate-100 focus:outline-none focus:border-teal-500"
        >
          <option value="All">All P&amp;L Statuses</option>
          <option value="Profit">Profitable Companies Only ({pnlSummaryStats.profitableCount})</option>
          <option value="Loss">Loss-Making Companies Only ({pnlSummaryStats.lossCount})</option>
          <option value="No Data">No Financial Data ({pnlSummaryStats.noDataCount})</option>
        </select>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-4">
          <div className="text-xs text-slate-400">Combined Revenue / Turnover</div>
          <div className="text-xl font-bold font-mono tabular-nums text-sky-400 mt-1.5">
            {formatINR(totals.revenue)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Across {totals.invoices} processed invoices
          </div>
        </div>

        <div className="bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-4">
          <div className="text-xs text-slate-400">Combined Expenses</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-100 mt-1.5">
            {formatINR(totals.expenses)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Total GST logged:{' '}
            <span className="font-mono text-teal-400">
              {formatINR(totals.cgst + totals.sgst + totals.igst)}
            </span>
          </div>
        </div>

        <div className="bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-4">
          <div className="text-xs text-slate-400">Portfolio Net Profit / (Loss)</div>
          <div
            className={`text-xl font-bold font-mono tabular-nums mt-1.5 flex items-center gap-1.5 ${
              pnlSummaryStats.netFirm > 0
                ? 'text-emerald-400'
                : pnlSummaryStats.netFirm < 0
                ? 'text-rose-400'
                : 'text-slate-200'
            }`}
          >
            {pnlSummaryStats.netFirm > 0 ? (
              <TrendingUp className="w-5 h-5 shrink-0" />
            ) : pnlSummaryStats.netFirm < 0 ? (
              <TrendingDown className="w-5 h-5 shrink-0" />
            ) : null}
            {formatSignedINR(pnlSummaryStats.netFirm)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Net operating margin:{' '}
            <span
              className={`font-mono font-semibold ${
                pnlSummaryStats.netMargin >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {pnlSummaryStats.netMargin}%
            </span>
          </div>
        </div>

        <div className="bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-4">
          <div className="text-xs text-slate-400">Company Profit / Loss Split</div>
          <div className="flex items-baseline gap-3 mt-1.5">
            <span className="text-lg font-bold font-mono text-emerald-400">
              {pnlSummaryStats.profitableCount} Profit
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-lg font-bold font-mono text-rose-400">
              {pnlSummaryStats.lossCount} Loss
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Future outlook:{' '}
            <span className="text-emerald-300 font-medium">{pnlSummaryStats.futureProfitCount} Profit</span>
            {' · '}
            <span className="text-rose-300 font-medium">{pnlSummaryStats.futureLossCount} Loss</span>
          </div>
        </div>
      </div>

      {/* Per-Company Profit / Loss & Future Prediction Table */}
      <section className="bg-[#0B1426] border border-[#1E2E4E] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1E2E4E] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100 font-display">
              Per-Company Profit / Loss &amp; Future Prediction
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Click any company row to inspect monthly trend, key drivers, and CA action plan
            </p>
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            Showing {visibleRows.length} of {companyPnLRows.length} companies
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1E2E4E] bg-[#081020] text-slate-400 font-semibold">
                <th className="py-3 px-4">Company</th>
                <th className="py-3 px-4 text-right">Revenue</th>
                <th className="py-3 px-4 text-right">Expenses</th>
                <th className="py-3 px-4 text-right">Net Profit / (Loss)</th>
                <th className="py-3 px-4">Current Status</th>
                <th className="py-3 px-4">Future Prediction (Next Qtr)</th>
                <th className="py-3 px-4 text-right">Projected Net</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#15223C]">
              {visibleRows.map((row) => {
                const aiPred = aiPredictionsByClient[row.client.id];
                const futureLabel = aiPred?.futurePrediction || row.baselinePrediction;
                const projectedQuarterNet =
                  aiPred?.projectedNextQuarterNet ?? row.baselineProjectedQuarterNet;
                const confidence = aiPred?.confidence || row.baselineConfidence;
                const reason = aiPred?.trendSignal || row.baselineReason;
                const drivers = aiPred?.keyDrivers?.length ? aiPred.keyDrivers : row.baselineDrivers;
                const recommendation = aiPred?.recommendedAction || row.baselineRecommendation;
                const isExpanded = expandedClientId === row.client.id;

                return (
                  <React.Fragment key={row.client.id}>
                    <tr
                      onClick={() =>
                        setExpandedClientId((prev) => (prev === row.client.id ? null : row.client.id))
                      }
                      className={`hover:bg-[#101C33] cursor-pointer transition-colors ${
                        isExpanded ? 'bg-[#0F1B32]' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          )}
                          <div>
                            <div className="font-semibold text-sky-400">{row.client.name}</div>
                            <div className="text-[11px] text-slate-400 font-mono">
                              {row.client.clientCode} · {row.client.type} · {row.dataBasis}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-100">
                        {formatINR(row.revenue)}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                        {formatINR(row.expenses)}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                        <span
                          className={
                            row.currentVerdict === 'Profit'
                              ? 'text-emerald-400'
                              : row.currentVerdict === 'Loss'
                              ? 'text-rose-400'
                              : 'text-slate-400'
                          }
                        >
                          {row.currentVerdict === 'Insufficient Data'
                            ? '—'
                            : formatSignedINR(row.netProfit)}
                        </span>
                        {row.marginPct !== null && (
                          <div className="text-[10px] font-normal text-slate-400">
                            {row.marginPct}% margin
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        {row.currentVerdict === 'Profit' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold text-[11px]">
                            <ArrowUpRight className="w-3 h-3" />
                            IN PROFIT
                          </span>
                        )}
                        {row.currentVerdict === 'Loss' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-300 font-semibold text-[11px]">
                            <ArrowDownRight className="w-3 h-3" />
                            IN LOSS
                          </span>
                        )}
                        {row.currentVerdict === 'Break-Even' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-semibold text-[11px]">
                            <Minus className="w-3 h-3" />
                            BREAK-EVEN
                          </span>
                        )}
                        {row.currentVerdict === 'Insufficient Data' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400 font-medium text-[11px]">
                            NO DATA
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {futureLabel === 'Predicted Profit' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-teal-500/15 border border-teal-500/40 text-teal-300 font-semibold text-[11px]">
                              <TrendingUp className="w-3 h-3" />
                              Likely Profit
                            </span>
                          )}
                          {futureLabel === 'Predicted Loss' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-300 font-semibold text-[11px]">
                              <TrendingDown className="w-3 h-3" />
                              Likely Loss
                            </span>
                          )}
                          {futureLabel === 'Break-Even / Uncertain' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-semibold text-[11px]">
                              <Minus className="w-3 h-3" />
                              Break-Even / Volatile
                            </span>
                          )}
                          {futureLabel === 'Insufficient Data' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400 font-medium text-[11px]">
                              Needs Data
                            </span>
                          )}
                          <span className="text-[10px] font-mono text-slate-400">
                            ({confidence}{aiPred ? ' · AI' : ''})
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                        {futureLabel === 'Insufficient Data' ? (
                          <span className="text-slate-500">—</span>
                        ) : (
                          <span
                            className={
                              projectedQuarterNet > 0
                                ? 'text-teal-300'
                                : projectedQuarterNet < 0
                                ? 'text-rose-300'
                                : 'text-amber-300'
                            }
                          >
                            {formatSignedINR(projectedQuarterNet)}
                          </span>
                        )}
                      </td>

                      <td
                        className="py-3.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openClientProfile(row.client.id)}
                          className="text-sky-400 hover:text-sky-300 font-medium hover:underline"
                        >
                          Profile
                        </button>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-[#081020]">
                        <td colSpan={8} className="p-4 border-t border-[#1A2B4D]">
                          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                            {/* Monthly P&L Series */}
                            <div className="lg:col-span-5 bg-[#0B1426] border border-[#1E2E4E] rounded-lg p-3.5 space-y-2.5">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-200">
                                  Monthly Profit / Loss History
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEntryClientId(row.client.id);
                                    setAddModalOpen(true);
                                  }}
                                  className="text-[11px] text-teal-400 hover:text-teal-300 font-medium inline-flex items-center gap-1"
                                >
                                  <Plus className="w-3 h-3" /> Add Month
                                </button>
                              </div>

                              {row.monthlySeries.length === 0 ? (
                                <div className="text-xs text-slate-400 py-4 text-center">
                                  No monthly revenue/expense rows recorded yet for {row.client.name}.
                                </div>
                              ) : (
                                <div className="space-y-1.5">
                                  {row.monthlySeries.map((m) => (
                                    <div
                                      key={m.month}
                                      className="flex items-center justify-between text-xs bg-[#081020] px-2.5 py-1.5 rounded border border-[#16233E] gap-2"
                                    >
                                      <span className="font-medium text-slate-200 truncate">{m.month}</span>
                                      <div className="flex items-center gap-2.5 font-mono tabular-nums shrink-0">
                                        <span className="text-sky-300">Rev {formatINR(m.revenue)}</span>
                                        <span className="text-slate-400">Exp {formatINR(m.expenses)}</span>
                                        <span
                                          className={`font-semibold ${
                                            m.net > 0
                                              ? 'text-emerald-400'
                                              : m.net < 0
                                              ? 'text-rose-400'
                                              : 'text-slate-300'
                                          }`}
                                        >
                                          {formatSignedINR(m.net)}
                                        </span>
                                        {(m.recordIds.length > 0 || m.docIds.length > 0) && (
                                          <button
                                            type="button"
                                            title="Delete this period's financial data"
                                            onClick={() =>
                                              setDeleteMonthTarget({
                                                clientName: row.client.name,
                                                month: m.month,
                                                recordIds: m.recordIds,
                                                docIds: m.docIds,
                                              })
                                            }
                                            className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Future Prediction Drivers & CA Action */}
                            <div className="lg:col-span-7 bg-[#0B1426] border border-[#1E2E4E] rounded-lg p-3.5 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                                  <Sparkles className="w-3.5 h-3.5 text-teal-400" />
                                  Future Forecast Analysis ({aiPred ? 'Gemini AI' : 'Quantitative Trend'})
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openCopilotWithPrompt(
                                      `Analyze the Profit/Loss and next-quarter forecast for ${row.client.name}: current revenue ${formatINR(row.revenue)}, expenses ${formatINR(row.expenses)}, net ${formatSignedINR(row.netProfit)}, open anomalies ${row.openAnomaliesCount}. What specific tax/cost actions should we advise?`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-300 hover:text-teal-200"
                                >
                                  <Bot className="w-3.5 h-3.5" />
                                  Deep-Dive with Copilot
                                </button>
                              </div>

                              <p className="text-xs text-slate-200 leading-relaxed">{reason}</p>

                              <div className="space-y-1">
                                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                  Key Drivers
                                </div>
                                <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
                                  {drivers.map((d, i) => (
                                    <li key={i}>{d}</li>
                                  ))}
                                </ul>
                              </div>

                              <div className="bg-[#081020] border border-[#192845] rounded px-3 py-2 text-xs text-slate-300">
                                <span className="font-semibold text-teal-300">Suggested Next Step: </span>
                                {recommendation}
                              </div>

                              {/* Audit & Arithmetic Calculation Proof for CA Presentation */}
                              <div className="bg-[#060C18] border border-[#1A2948] rounded px-3 py-2.5 text-[11px] space-y-1">
                                <div className="flex items-center gap-1.5 font-semibold text-sky-300">
                                  <Calculator className="w-3.5 h-3.5" />
                                  P&amp;L Arithmetic &amp; Data Proof ({row.dataBasis})
                                </div>
                                <div className="font-mono text-slate-300">
                                  Revenue ({formatINR(row.revenue)}) − Expenses ({formatINR(row.expenses)}) ={' '}
                                  <span
                                    className={`font-semibold ${
                                      row.netProfit > 0
                                        ? 'text-emerald-400'
                                        : row.netProfit < 0
                                        ? 'text-rose-400'
                                        : 'text-slate-200'
                                    }`}
                                  >
                                    {formatSignedINR(row.netProfit)}
                                  </span>
                                  {row.marginPct !== null ? ` (${row.marginPct}% Net Margin)` : ''}
                                </div>
                                <div className="text-slate-400">
                                  Aggregated across {row.recordCount} ledger period record(s) and {row.invoices} invoice(s) in {fyFilter === 'All' ? 'all financial years' : fyFilter}.
                                </div>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}

              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No companies match the selected Profit/Loss filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-100 font-display mb-1">
            Monthly Revenue vs Expenses
          </h2>
          <p className="text-xs text-slate-400 mb-4">
            Aggregated across filtered companies &amp; source records
          </p>
          <InteractiveBarChart
            data={monthlyChartData}
            primaryName="Income / Revenue"
            secondaryName="Expenses"
            primaryColor="#3B82F6"
            secondaryColor="#14B8A6"
            valueFormatter={(v) => `₹${(v / 100000).toFixed(1)}L`}
            height={220}
          />
        </section>

        <section className="lg:col-span-5 bg-[#0B1426] border border-[#1E2E4E] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100 font-display mb-1">
              GST Breakdown
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              CGST, SGST, and IGST split from invoice summaries
            </p>
            <DonutBreakdownChart
              segments={[
                { label: 'CGST', value: totals.cgst, color: '#3B82F6' },
                { label: 'SGST', value: totals.sgst, color: '#14B8A6' },
                { label: 'IGST', value: totals.igst, color: '#F59E0B' },
              ]}
              centerLabel="Total GST"
              centerValue={`₹${((totals.cgst + totals.sgst + totals.igst) / 100000).toFixed(1)}L`}
              valueFormatter={formatINR}
            />
          </div>

          <div className="pt-4 mt-4 border-t border-[#192845]">
            <div className="text-xs font-semibold text-slate-200 mb-2">
              Financial Year Net Profit / (Loss) Comparison
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              {fyComparison.map((f) => (
                <div key={f.label} className="bg-[#081020] border border-[#192845] rounded-lg p-2.5">
                  <div className="text-slate-400">{f.label}</div>
                  <div
                    className={`font-mono font-semibold mt-0.5 ${
                      f.primary > 0
                        ? 'text-emerald-400'
                        : f.primary < 0
                        ? 'text-rose-400'
                        : 'text-slate-100'
                    }`}
                  >
                    {formatSignedINR(f.primary)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Quick Record Monthly P&L Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0B1426] border border-[#223559] rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#1E2E4E] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100 font-display">
                Record Monthly Revenue &amp; Expenses
              </h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMonthlyEntry} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Company *</label>
                <select
                  required
                  value={entryClientId}
                  onChange={(e) => setEntryClientId(e.target.value)}
                  className="w-full px-3 py-2 bg-[#081020] border border-[#223559] rounded-lg text-slate-100"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.clientCode})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Financial Year</label>
                  <select
                    value={entryFY}
                    onChange={(e) => setEntryFY(e.target.value as FinancialYear)}
                    className="w-full px-3 py-2 bg-[#081020] border border-[#223559] rounded-lg text-slate-100"
                  >
                    {settings.availableFinancialYears.map((fy) => (
                      <option key={fy}>{fy}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-medium mb-1">Month (e.g. Dec 2026) *</label>
                  <input
                    required
                    value={entryMonth}
                    onChange={(e) => setEntryMonth(e.target.value)}
                    placeholder="Dec 2026"
                    className="w-full px-3 py-2 bg-[#081020] border border-[#223559] rounded-lg text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Source Classification</label>
                <select
                  value={entrySource}
                  onChange={(e) =>
                    setEntrySource(e.target.value as FinancialSummaryRecord['sourceType'])
                  }
                  className="w-full px-3 py-2 bg-[#081020] border border-[#223559] rounded-lg text-slate-100"
                >
                  <option value="Finalized Accounting Record">Finalized Accounting Record</option>
                  <option value="Document-Extracted (Provisional)">Document-Extracted (Provisional)</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Revenue (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={entryRevenue}
                    onChange={(e) => setEntryRevenue(e.target.value)}
                    placeholder="500000"
                    className="w-full px-3 py-2 font-mono bg-[#081020] border border-[#223559] rounded-lg text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Expenses (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={entryExpenses}
                    onChange={(e) => setEntryExpenses(e.target.value)}
                    placeholder="380000"
                    className="w-full px-3 py-2 font-mono bg-[#081020] border border-[#223559] rounded-lg text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Total GST (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={entryGst}
                    onChange={(e) => setEntryGst(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 font-mono bg-[#081020] border border-[#223559] rounded-lg text-slate-100"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-300 bg-[#081020] border border-[#223559] rounded-lg hover:bg-[#101C33]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 rounded-lg"
                >
                  Save to Firestore
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={clearAllOpen}
        onClose={() => setClearAllOpen(false)}
        onConfirm={() => {
          void deleteAllFinancialRecords();
        }}
        title="Clear All Financial P&L Records"
        message={`Permanently delete all ${financialRecords.length} P&L ledger record(s) from Firestore? Clients and verified documents in Document Vault remain intact.`}
        confirmLabel="Clear All P&L"
        destructive
      />

      <ConfirmDialog
        open={!!deleteMonthTarget}
        onClose={() => setDeleteMonthTarget(null)}
        onConfirm={() => {
          if (!deleteMonthTarget) return;
          void (async () => {
            if (deleteMonthTarget.recordIds.length > 0) {
              await Promise.all(deleteMonthTarget.recordIds.map((id) => deleteFinancialRecord(id)));
            } else if (deleteMonthTarget.docIds.length > 0) {
              await Promise.all(deleteMonthTarget.docIds.map((id) => deleteDocument(id)));
            }
          })();
        }}
        title="Delete Period Financial Data"
        message={
          deleteMonthTarget
            ? deleteMonthTarget.recordIds.length > 0
              ? `Permanently delete ${deleteMonthTarget.recordIds.length} P&L ledger record(s) for ${deleteMonthTarget.clientName} (${deleteMonthTarget.month})?`
              : `This month's figures are derived from ${deleteMonthTarget.docIds.length} invoice document(s) in Document Vault for ${deleteMonthTarget.clientName} (${deleteMonthTarget.month}). Delete those document record(s) permanently?`
            : ''
        }
        confirmLabel="Delete"
        destructive
      />
    </div>
  );
};
