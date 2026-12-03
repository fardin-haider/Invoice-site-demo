import { formatMoney } from '@/lib/money'
import type { MonthReport } from './math'
export function MonthlyChart({
  months,
  currency,
}: {
  months: MonthReport[]
  currency: string
}) {
  const max = Math.max(1, ...months.flatMap((m) => [m.sales, m.expenses]))
  return (
    <div className="rounded-xl border bg-card p-5">
      <h2 className="text-lg font-semibold">Monthly revenue and expenses</h2>
      <p className="mb-5 text-sm text-muted-foreground">
        Sales before tax · last six months · {currency} · Bangladesh time
      </p>
      <div className="mb-3 flex gap-5 text-xs">
        <span>
          <span className="mr-2 inline-block size-3 rounded bg-primary" />
          Sales before tax
        </span>
        <span>
          <span className="mr-2 inline-block size-3 rounded bg-amber-500" />
          Expenses
        </span>
      </div>
      <svg
        viewBox="0 0 660 220"
        role="img"
        aria-label="Monthly sales before tax and expenses chart. Exact values appear in the table below."
        className="w-full"
      >
        <line
          x1="15"
          y1="185"
          x2="650"
          y2="185"
          stroke="currentColor"
          opacity=".2"
        />
        {months.map((m, index) => {
          const x = 35 + index * 105
          const sales = (m.sales / max) * 155,
            cost = (m.expenses / max) * 155
          return (
            <g key={m.month}>
              <title>
                {m.month}: sales {formatMoney(m.sales, currency)}, expenses{' '}
                {formatMoney(m.expenses, currency)}
              </title>
              <rect
                x={x}
                y={185 - sales}
                width="28"
                height={sales}
                rx="3"
                className="fill-primary"
              />
              <rect
                x={x + 32}
                y={185 - cost}
                width="28"
                height={cost}
                rx="3"
                className="fill-amber-500"
              />
              <text
                x={x + 30}
                y="208"
                textAnchor="middle"
                fontSize="11"
                fill="currentColor"
              >
                {m.month}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <caption className="sr-only">
            Monthly financial figures in {currency}
          </caption>
          <thead>
            <tr>
              {[
                'Month',
                'Sales before tax',
                'Net collected',
                'Expenses',
                'Profit before tax',
                'Cash after expenses',
              ].map((h) => (
                <th key={h} className="p-3">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month} className="border-t">
                <th scope="row" className="p-3">
                  {m.month}
                </th>
                {[m.sales, m.collected, m.expenses, m.profit, m.cash].map(
                  (v, i) => (
                    <td key={i} className="whitespace-nowrap p-3">
                      {formatMoney(v, currency)}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
