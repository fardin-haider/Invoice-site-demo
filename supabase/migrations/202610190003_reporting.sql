BEGIN;
-- Invoker security preserves existing RLS. Currency totals are never mixed.
-- JSON money values are decimal integer strings, preventing JSON/JS precision loss.
CREATE FUNCTION public.dashboard_report(p_currency text DEFAULT 'BDT') RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
WITH bounds AS (
 SELECT (now() AT TIME ZONE 'Asia/Dhaka')::date AS today,
 date_trunc('month',now() AT TIME ZONE 'Asia/Dhaka')::date AS month_start
), issued AS (
 SELECT * FROM public.invoice_balances WHERE owner_id=(SELECT auth.uid()) AND currency=p_currency AND status='issued'
), events AS (
 SELECT e.* FROM public.payment_events e JOIN issued i ON i.id=e.invoice_id AND i.owner_id=e.owner_id
), costs AS (
 SELECT * FROM public.expenses WHERE owner_id=(SELECT auth.uid()) AND currency=p_currency AND deleted_at IS NULL
), months AS (
 SELECT generate_series(b.month_start-interval '5 months',b.month_start,interval '1 month')::date AS month FROM bounds b
), monthly AS (
 SELECT m.month,
 coalesce((SELECT sum(i.subtotal_minor::numeric-i.discount_minor) FROM issued i WHERE i.issue_date>=m.month AND i.issue_date<(m.month+interval '1 month')::date),0) AS sales,
 coalesce((SELECT sum(e.amount_minor::numeric) FROM events e WHERE e.event_date>=m.month AND e.event_date<(m.month+interval '1 month')::date),0) AS collected,
 coalesce((SELECT sum(c.amount_minor::numeric) FROM costs c WHERE c.expense_date>=m.month AND c.expense_date<(m.month+interval '1 month')::date),0) AS expenses
 FROM months m
)
SELECT jsonb_build_object(
 'currency',p_currency,'as_of',(SELECT today FROM bounds),
 'total_sales_minor',coalesce((SELECT sum(total_minor::numeric) FROM issued),0)::text,
 'collected_minor',coalesce((SELECT sum(amount_minor::numeric) FROM events),0)::text,
 'outstanding_minor',coalesce((SELECT sum(balance_due_minor::numeric) FROM issued),0)::text,
 'overdue_minor',coalesce((SELECT sum(balance_due_minor::numeric) FROM issued WHERE due_date<(SELECT today FROM bounds)),0)::text,
 'paid_this_month_minor',(SELECT collected::text FROM monthly WHERE month=(SELECT month_start FROM bounds)),
 'months',(SELECT jsonb_agg(jsonb_build_object('month',to_char(month,'YYYY-MM'),'sales_minor',sales::text,'collected_minor',collected::text,'expenses_minor',expenses::text,'profit_minor',(sales-expenses)::text,'cash_minor',(collected-expenses)::text) ORDER BY month) FROM monthly)
);
$$;
REVOKE ALL ON FUNCTION public.dashboard_report(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_report(text) TO authenticated;
COMMIT;
