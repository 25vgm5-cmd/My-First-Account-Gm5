import React, {useMemo, useState} from 'react';
import {Download, Printer} from 'lucide-react';
import {useVault} from '../context/VaultContext';
import {t} from '../i18n/translations';
import {
  exportTransactionsToExcel,
  formatDateDisplay,
  formatMoney,
} from '../utils/formatters';
import {CategoryDonutChart} from './Charts';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const MonthlyReportsView: React.FC = () => {
  const {settings, categories, transactions} = useVault();

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth()); // 0..11
  const [donutType, setDonutType] = useState<'expense' | 'income'>('expense');

  const availableYears = useMemo(() => {
    const yrs = new Set<number>([now.getFullYear()]);
    for (const tx of transactions) {
      const y = parseInt(tx.date.slice(0, 4), 10);
      if (!Number.isNaN(y)) yrs.add(y);
    }
    return Array.from(yrs).sort((a, b) => b - a);
  }, [transactions, now]);

  const monthPrefix = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;
  const monthStartDate = `${monthPrefix}-01`;

  const monthTransactions = useMemo(
    () => transactions.filter((tx) => tx.date.startsWith(monthPrefix)),
    [transactions, monthPrefix]
  );

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  // Starting balance entering the selected month (settings.openingBalance + all transactions prior to monthStartDate)
  const monthOpeningBalanceCents = useMemo(() => {
    let balCents = Math.round((settings.openingBalance || 0) * 100);
    for (const tx of transactions) {
      if (tx.date < monthStartDate) {
        const amtCents = Math.round(tx.amount * 100);
        balCents += tx.type === 'income' ? amtCents : -amtCents;
      }
    }
    return balCents;
  }, [transactions, settings.openingBalance, monthStartDate]);

  const report = useMemo(() => {
    let totalIncomeCents = 0;
    let totalExpensesCents = 0;
    const byCat = new Map<string, {name: string; type: 'income' | 'expense'; amount: number}>();

    const chronological = [...monthTransactions].sort((a, b) =>
      a.date !== b.date ? a.date.localeCompare(b.date) : a.createdAt - b.createdAt
    );

    let runningCents = monthOpeningBalanceCents;
    const ledgerRows = chronological.map((tx, idx) => {
      const amtCents = Math.round(tx.amount * 100);
      const openingCents = runningCents;
      const netCents = tx.type === 'income' ? amtCents : -amtCents;
      const closingCents = openingCents + netCents;
      runningCents = closingCents;

      if (tx.type === 'income') totalIncomeCents += amtCents;
      else totalExpensesCents += amtCents;

      const cat = catMap.get(tx.categoryId);
      const catName = cat?.name || 'Others';
      const key = `${tx.type}::${catName}`;
      const existing = byCat.get(key) || {
        name: catName,
        type: tx.type,
        amount: 0,
      };
      existing.amount += tx.amount;
      byCat.set(key, existing);

      const description = tx.notes ? `${catName} — ${tx.notes}` : catName;

      return {
        sNo: idx + 1,
        id: tx.id,
        date: tx.date,
        description,
        income: tx.type === 'income' ? tx.amount : 0,
        expense: tx.type === 'expense' ? tx.amount : 0,
        openingBalance: openingCents / 100,
        net: netCents / 100,
        closingBalance: closingCents / 100,
      };
    });

    const totalIncome = totalIncomeCents / 100;
    const totalExpenses = totalExpensesCents / 100;
    const netIncome = (totalIncomeCents - totalExpensesCents) / 100;
    const savings = Math.max(0, netIncome);
    const savingsRate = totalIncome > 0 ? Math.round((netIncome / totalIncome) * 100) : 0;

    const breakdown = Array.from(byCat.values()).sort((a, b) => b.amount - a.amount);
    const expenseDonutItems = breakdown
      .filter((b) => b.type === 'expense')
      .map((b) => ({label: b.name, amount: b.amount}));
    const incomeDonutItems = breakdown
      .filter((b) => b.type === 'income')
      .map((b) => ({label: b.name, amount: b.amount}));

    return {
      totalIncome,
      totalExpenses,
      netIncome,
      savings,
      savingsRate,
      breakdown,
      expenseDonutItems,
      incomeDonutItems,
      ledgerRows,
      monthOpeningBalance: monthOpeningBalanceCents / 100,
      monthClosingBalance: runningCents / 100,
    };
  }, [monthTransactions, catMap, monthOpeningBalanceCents]);

  return (
    <div className="space-y-6">
      <div className="app-sticky-header -mt-6 pt-6 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 flex flex-wrap items-center justify-between gap-4 pb-4 border-b app-border">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {t(settings.language, 'navMonthly')}
          </h1>
          <p className="mt-1 text-xs sm:text-sm app-text-muted">
            {MONTHS[selectedMonth]} {selectedYear} · {monthTransactions.length} transactions
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            className="rounded-lg border app-input px-3 py-2 text-xs font-medium min-h-[40px]"
          >
            {MONTHS.map((m, idx) => (
              <option key={m} value={idx}>
                {m}
              </option>
            ))}
          </select>

          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="rounded-lg border app-input px-3 py-2 text-xs font-mono-tabular font-medium min-h-[40px]"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => window.print()}
            className="hidden lg:inline-flex items-center gap-1.5 rounded-lg border app-border px-3 py-2 text-xs font-medium app-text-secondary min-h-[40px]"
          >
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">{t(settings.language, 'printLedger')}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              exportTransactionsToExcel(
                monthTransactions,
                categories,
                settings.currency,
                settings.dateFormat,
                `MyFirstAccount_${monthPrefix}`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border app-border px-3 py-2 text-xs font-medium app-text-secondary min-h-[40px]"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">{t(settings.language, 'exportExcel')}</span>
          </button>
        </div>
      </div>

      {/* 4 Monthly KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border app-surface p-5">
          <div className="text-xs app-text-muted">Total Income</div>
          <div
            className="mt-2 app-zoom-kpi font-bold font-mono-tabular"
            style={{color: 'var(--income-text)'}}
          >
            {formatMoney(report.totalIncome, settings.currency, settings.numberFormat)}
          </div>
        </div>

        <div className="rounded-xl border app-surface p-5">
          <div className="text-xs app-text-muted">Total Expenses</div>
          <div
            className="mt-2 app-zoom-kpi font-bold font-mono-tabular"
            style={{color: 'var(--expense-text)'}}
          >
            {formatMoney(report.totalExpenses, settings.currency, settings.numberFormat)}
          </div>
        </div>

        <div className="rounded-xl border app-surface p-5">
          <div className="text-xs app-text-muted">{t(settings.language, 'netIncome')}</div>
          <div
            className="mt-2 app-zoom-kpi font-bold font-mono-tabular"
            style={{
              color: report.netIncome >= 0 ? 'var(--income-text)' : 'var(--expense-text)',
            }}
          >
            {formatMoney(report.netIncome, settings.currency, settings.numberFormat, {
              showSign: true,
            })}
          </div>
        </div>

        <div className="rounded-xl border app-surface p-5">
          <div className="text-xs app-text-muted">{t(settings.language, 'savings')}</div>
          <div className="mt-2 app-zoom-kpi font-bold font-mono-tabular">
            {formatMoney(report.savings, settings.currency, settings.numberFormat)}
          </div>
          <div className="mt-1 text-xs app-text-muted font-mono-tabular">
            Savings Rate: {report.savingsRate}%
          </div>
        </div>
      </div>

      {/* Category Breakdown + Category-wise Breakdown (Matched Equal Height) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-xl border app-surface overflow-hidden flex flex-col h-full">
          <div className="px-5 py-3.5 border-b app-border flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Category Breakdown</h2>
              <p className="text-xs app-text-muted mt-0.5">
                {donutType === 'expense'
                  ? 'Expense breakdown based on the selected month filter.'
                  : 'Income breakdown based on the selected month filter.'}
              </p>
            </div>
            <div className="no-print inline-flex rounded-lg border app-border p-0.5 app-surface-elevated text-xs">
              <button
                type="button"
                onClick={() => setDonutType('expense')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  donutType === 'expense'
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'app-text-muted hover:app-text-secondary'
                }`}
              >
                Expenses
              </button>
              <button
                type="button"
                onClick={() => setDonutType('income')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  donutType === 'income'
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'app-text-muted hover:app-text-secondary'
                }`}
              >
                Income
              </button>
            </div>
          </div>
          <div className="p-5 flex-1">
            <CategoryDonutChart
              items={
                donutType === 'expense' ? report.expenseDonutItems : report.incomeDonutItems
              }
              totalLabel={donutType === 'expense' ? 'Total Expenses' : 'Total Income'}
              totalAmount={donutType === 'expense' ? report.totalExpenses : report.totalIncome}
              emptyText={`No ${donutType === 'expense' ? 'expenses' : 'income'} recorded for ${MONTHS[selectedMonth]} ${selectedYear}.`}
              currency={settings.currency}
              numberFormat={settings.numberFormat}
            />
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border app-surface overflow-hidden flex flex-col h-full">
          <div className="px-5 py-4 border-b app-border">
            <h2 className="text-base font-semibold">Category-wise Breakdown</h2>
          </div>
          {report.breakdown.length === 0 ? (
            <div className="p-8 flex-1 flex items-center justify-center text-center text-sm app-text-muted">
              No transactions for {MONTHS[selectedMonth]} {selectedYear}.
            </div>
          ) : (
            <div className="divide-y app-border app-zoom-list flex-1">
              {report.breakdown.map((item) => {
                const denom =
                  item.type === 'income' ? report.totalIncome : report.totalExpenses;
                const share = denom > 0 ? ((item.amount / denom) * 100).toFixed(1) : '0.0';
                return (
                  <div
                    key={`${item.type}-${item.name}`}
                    className="px-5 py-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-medium">{item.name}</div>
                      <div className="app-zoom-list-sm app-text-muted font-mono-tabular">
                        {item.type === 'income' ? 'Income' : 'Expense'} · {share}%
                      </div>
                    </div>
                    <div
                      className="font-mono-tabular font-semibold"
                      style={{
                        color:
                          item.type === 'income' ? 'var(--income-text)' : 'var(--expense-text)',
                      }}
                    >
                      {formatMoney(item.amount, settings.currency, settings.numberFormat)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Monthly Detailed Report Table */}
      <div className="rounded-xl border app-surface overflow-hidden">
        <div className="px-5 py-4 border-b app-border flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">
              {MONTHS[selectedMonth]} {selectedYear} — Monthly Report
            </h2>
            <p className="text-xs app-text-muted font-mono-tabular mt-0.5">
              Opening Balance:{' '}
              {formatMoney(
                report.monthOpeningBalance,
                settings.currency,
                settings.numberFormat
              )}{' '}
              · Closing Balance:{' '}
              {formatMoney(
                report.monthClosingBalance,
                settings.currency,
                settings.numberFormat
              )}
            </p>
          </div>
          <span className="text-xs app-text-muted font-mono-tabular">
            {report.ledgerRows.length} entries
          </span>
        </div>

        {report.ledgerRows.length === 0 ? (
          <div className="p-8 text-center text-sm app-text-muted">
            No transactions recorded for {MONTHS[selectedMonth]} {selectedYear}.
          </div>
        ) : (
          <>
            {/* Mobile Compact Report Cards */}
            <div className="md:hidden print:hidden divide-y app-border app-zoom-list">
              {report.ledgerRows.map((row) => (
                <div key={row.id} className="px-4 py-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium truncate">
                        <span className="font-mono-tabular text-xs app-text-muted mr-1.5">
                          #{row.sNo}
                        </span>
                        {row.description}
                      </div>
                      <div className="app-zoom-list-xs app-text-muted font-mono-tabular mt-0.5">
                        {formatDateDisplay(row.date, settings.dateFormat)}
                      </div>
                    </div>
                    <div
                      className="font-mono-tabular font-semibold shrink-0"
                      style={{
                        color: row.income > 0 ? 'var(--income-text)' : 'var(--expense-text)',
                      }}
                    >
                      {row.income > 0
                        ? `+${formatMoney(row.income, settings.currency, settings.numberFormat)}`
                        : `-${formatMoney(row.expense, settings.currency, settings.numberFormat)}`}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono-tabular app-text-muted">
                    <div>
                      <span className="block opacity-75">Opening</span>
                      <span className="app-text-secondary">
                        {formatMoney(row.openingBalance, settings.currency, settings.numberFormat)}
                      </span>
                    </div>
                    <div className="text-center">
                      <span className="block opacity-75">Net</span>
                      <span
                        style={{
                          color: row.net >= 0 ? 'var(--income-text)' : 'var(--expense-text)',
                        }}
                      >
                        {formatMoney(row.net, settings.currency, settings.numberFormat, {
                          showSign: true,
                        })}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block opacity-75">Closing</span>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {formatMoney(row.closingBalance, settings.currency, settings.numberFormat)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
              <div className="px-4 py-3 app-surface-elevated space-y-1.5 text-xs font-mono-tabular">
                <div className="flex items-center justify-between font-semibold">
                  <span>Month Total ({report.ledgerRows.length})</span>
                  <span
                    style={{
                      color:
                        report.netIncome >= 0 ? 'var(--income-text)' : 'var(--expense-text)',
                    }}
                  >
                    Net:{' '}
                    {formatMoney(report.netIncome, settings.currency, settings.numberFormat, {
                      showSign: true,
                    })}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] app-text-muted">
                  <span>
                    In: {formatMoney(report.totalIncome, settings.currency, settings.numberFormat)}
                  </span>
                  <span>
                    Out:{' '}
                    {formatMoney(report.totalExpenses, settings.currency, settings.numberFormat)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] app-text-muted">
                  <span>
                    Open:{' '}
                    {formatMoney(
                      report.monthOpeningBalance,
                      settings.currency,
                      settings.numberFormat
                    )}
                  </span>
                  <span className="font-semibold text-[var(--text-primary)]">
                    Close:{' '}
                    {formatMoney(
                      report.monthClosingBalance,
                      settings.currency,
                      settings.numberFormat
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Desktop & Print 8-Column Report Table */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="w-full text-left border-collapse app-zoom-list">
                <thead>
                  <tr className="border-b app-border app-surface-elevated app-zoom-list-sm app-text-muted">
                    <th className="py-3 px-4 font-medium whitespace-nowrap">S.No</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Date</th>
                    <th className="py-3 px-4 font-medium">Description</th>
                    <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Income</th>
                    <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Expense</th>
                    <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                      Opening Balance
                    </th>
                    <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Net</th>
                    <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                      Closing Balance
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y app-border">
                  {report.ledgerRows.map((row) => (
                    <tr key={row.id} className="hover:bg-black/5 dark:hover:bg-white/[0.03]">
                      <td className="py-3 px-4 font-mono-tabular text-xs app-text-muted whitespace-nowrap">
                        {row.sNo}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                        {formatDateDisplay(row.date, settings.dateFormat)}
                      </td>
                      <td className="py-3 px-4 max-w-[260px] truncate">{row.description}</td>
                      <td
                        className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap"
                        style={{color: row.income > 0 ? 'var(--income-text)' : undefined}}
                      >
                        {row.income > 0
                          ? formatMoney(row.income, settings.currency, settings.numberFormat)
                          : '—'}
                      </td>
                      <td
                        className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap"
                        style={{color: row.expense > 0 ? 'var(--expense-text)' : undefined}}
                      >
                        {row.expense > 0
                          ? formatMoney(row.expense, settings.currency, settings.numberFormat)
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular app-text-secondary whitespace-nowrap">
                        {formatMoney(row.openingBalance, settings.currency, settings.numberFormat)}
                      </td>
                      <td
                        className="py-3 px-4 text-right font-mono-tabular font-medium whitespace-nowrap"
                        style={{
                          color: row.net >= 0 ? 'var(--income-text)' : 'var(--expense-text)',
                        }}
                      >
                        {formatMoney(row.net, settings.currency, settings.numberFormat, {
                          showSign: true,
                        })}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold whitespace-nowrap">
                        {formatMoney(row.closingBalance, settings.currency, settings.numberFormat)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 app-border app-surface-elevated font-semibold">
                    <td className="py-3 px-4 font-mono-tabular text-xs" colSpan={3}>
                      Month Total ({report.ledgerRows.length} entries)
                    </td>
                    <td
                      className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap"
                      style={{color: 'var(--income-text)'}}
                    >
                      {formatMoney(report.totalIncome, settings.currency, settings.numberFormat)}
                    </td>
                    <td
                      className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap"
                      style={{color: 'var(--expense-text)'}}
                    >
                      {formatMoney(report.totalExpenses, settings.currency, settings.numberFormat)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                      {formatMoney(
                        report.monthOpeningBalance,
                        settings.currency,
                        settings.numberFormat
                      )}
                    </td>
                    <td
                      className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap"
                      style={{
                        color:
                          report.netIncome >= 0 ? 'var(--income-text)' : 'var(--expense-text)',
                      }}
                    >
                      {formatMoney(report.netIncome, settings.currency, settings.numberFormat, {
                        showSign: true,
                      })}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                      {formatMoney(
                        report.monthClosingBalance,
                        settings.currency,
                        settings.numberFormat
                      )}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
