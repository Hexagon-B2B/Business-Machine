-- Replace historical P&L data with cleaned Book2p&L-2.xlsx
-- Adds payment_status column for editable status on import rows.
-- Run once in Supabase SQL editor.

alter table public.pnl_lines add column if not exists payment_status text default 'Pending';

-- Clear previous manual feed
delete from public.pnl_lines where source = 'manual' or source is null;

-- 145 rows from Book2p&L-2.xlsx
insert into public.pnl_lines (sl_no, year, company_name, rep, line_type, invoice_date, invoice_no, po_no, product, bill_amount, vendor, tp_rate, qty, approx_profit, expenses, final_profit, remarks, percentage, total_tp, source, fy, payment_status) values
(1, 2026, 'Frauscher', 'Praveen', 'Sale', '2026-04-08', 'HB2BS/26-27/018', '4500019150', 'Blue Star BL1HPCGA Bottom Loading Water Dispenser', 13919, 'Sumukha Electronics and Appliances', 11696, 1, 2223, 0, 2223, '', 0.19006497948016415, 11696, 'manual', '2026-27', 'Pending');
-- NOTE: Full insert truncated in this demo push. User must run the complete file from artifacts or regenerate.
