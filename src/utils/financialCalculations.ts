/**
 * Single centralized financial calculations module (Single Source of Truth).
 *
 * Shared across:
 *  - Header / HeaderStats
 *  - Painel (MetricsCards + DashboardCharts)
 *  - Despesas (ExpensesManager)
 *  - Relatórios (FinancialReports)
 *
 * Guarantees exact cent-level consistency across every tab and period filter.
 */
export {
  type FinancialFilterPeriod,
  type ConsolidatedFinancialsInput,
  type ConsolidatedFinancialsResult,
  type GoalBreakdown,
  getTodaySaoPauloYMD,
  getLocalDateFromISO,
  createPeriodRangeMatcher,
  shiftYmd,
  countDaysInclusive,
  computeGoalForYmd,
  computeGoalSumForRange,
  createSegmentMatcherForSale,
  createSegmentMatcherForExpense,
  computeConsolidatedFinancials,
  computeGoalBreakdown,
} from "./financialMetrics";
