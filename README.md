# LedgerCal — Personal Expense Tracker (Netlify + Supabase)

A production-ready personal finance & expense tracking application built around an **interactive monthly calendar**, powered by **React, TypeScript, Vite, Tailwind CSS, Recharts, Supabase (Auth + PostgreSQL + RLS)**, and deployable directly from GitHub to **Netlify** with zero separate backend servers.

**Live Demo:** Check out the working application at [https://ledger-calender.netlify.app/](https://ledger-calender.netlify.app/)

---

## Features

- **Interactive Monthly Calendar Dashboard**: Opening Balance, Current Balance, Total Spent, and Total Credited calculated in precision-safe integer paise, with daily green/red summaries and one-click Daily Transaction Drawer.
- **Category-Grouped Daily View**: Individual transactions stored in Supabase are automatically grouped by category per day with expand/collapse, inline editing, and deletion.
- **Multiple Accounts & Credit Card Reconciliation**: Bank Account, UPI, Cash, Savings Account, Credit Card, and Other. Linked internal transfers and credit card repayments adjust individual account balances without inflating income or expense totals.
- **Browser-Side Statement Importer**: Drag-and-drop CSV (PapaParse), Excel `.xlsx`/`.xls` (SheetJS), selectable-text PDF (PDF.js), and scanned PDF OCR (Tesseract.js) with flexible column mapping, rule-based + learned categorization, and duplicate detection.
- **Bank-Grade PDF & Spreadsheet Export**: Locally generated A4 PDF statements (`jsPDF` + `jsPDF-AutoTable`) with repeated headers, green/red styling, category & payment-method summaries, and reconciled closing balances, plus CSV and Excel exports.
- **Live Analytics**: Recharts visualizations for Income vs Expense, Category Spending, Daily Spending Trend, 6-Month Balance Trend, Highest Spending Days, and Month-over-Month comparisons.
- **Security & Portability**: Supabase Email/Password Auth, password reset, strict PostgreSQL Row Level Security (`auth.uid() = user_id`), and full JSON backup/restore.

---

## A. Install Dependencies

```bash
git clone <your-github-repo-url>
cd <repo-folder>
npm install
```

*(Requires Node.js 20+ or 22+.)*

---

## B. Create a Supabase Project

1. Sign in at [supabase.com](https://supabase.com) and click **New Project**.
2. Choose an organization, project name, database password, and region.
3. Wait for the database to finish provisioning.
4. Go to **Project Settings → API** and note:
   - **Project URL** (`VITE_SUPABASE_URL`)
   - **anon / public** API key (`VITE_SUPABASE_ANON_KEY`)

> **Security Note:** NEVER expose or commit your `service_role` key in frontend code, `.env`, or Netlify frontend environment variables.

---

## C. Run the SQL Migration Scripts

In your Supabase Dashboard, open **SQL Editor → New Query** and execute the three migration files in order:

1. [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql)  
   Creates `profiles`, `accounts`, `categories`, `import_batches`, `transactions`, `user_settings`, and the `handle_new_user()` trigger that seeds default accounts and categories on signup.
2. [`supabase/migrations/002_rls_policies.sql`](./supabase/migrations/002_rls_policies.sql)  
   Enables and forces Row Level Security (`auth.uid() = user_id`) on every table.
3. [`supabase/migrations/003_indexes.sql`](./supabase/migrations/003_indexes.sql)  
   Creates indexes for calendar date-range queries, account balances, category grouping, and duplicate reference lookups.

---

## D. Configure Supabase Authentication

1. In Supabase Dashboard, go to **Authentication → Providers → Email**.
2. Ensure **Email** provider is enabled.
3. Enable **Confirm email** if you want email verification on registration (recommended for production).
4. Under **Authentication → URL Configuration**:
   - **Site URL**: `http://localhost:5173` during local development (update to your Netlify URL once deployed).
   - **Redirect URLs**: Add both:
     - `http://localhost:5173/**`
     - `https://<your-site-name>.netlify.app/**`

---

## E. Configure Environment Variables

Copy `.env.example` to `.env` in the project root:

```bash
cp .env.example .env
```

Fill in your Supabase public credentials:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-public-key
```

---

## F. Run Locally

```bash
npm run dev
```

Open `http://localhost:5173`. Run tests anytime with:

```bash
npm test
```

---

## G. Connect GitHub to Netlify

1. Push this repository to GitHub (`main` branch).
2. Log in to [app.netlify.com](https://app.netlify.com) and click **Add new site → Import an existing project**.
3. Select **GitHub** and authorize access to your repository.
4. Netlify automatically detects settings from `netlify.toml`:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`

---

## H. Configure Netlify Environment Variables

Before or after the initial deploy, in Netlify go to:

**Site configuration → Environment variables → Add a variable**

Add:
- `VITE_SUPABASE_URL` = `https://your-project-id.supabase.co`
- `VITE_SUPABASE_ANON_KEY` = `your-supabase-anon-public-key`

---

## I. Deploy the Application

1. Click **Deploy site** (or trigger a redeploy after setting environment variables so Vite bakes them into the bundle).
2. `netlify.toml` and `public/_redirects` automatically configure SPA fallback (`/* -> /index.html` with status `200`) so refreshing nested routes like `/calendar`, `/transactions`, `/analytics`, or `/reset-password` works cleanly.

---

## J. Configure Supabase Auth URLs for Production Netlify Domain

Once Netlify assigns your production URL (e.g., `https://ledgercal-app.netlify.app` or your custom domain):

1. Open **Supabase Dashboard → Authentication → URL Configuration**.
2. Set **Site URL** to `https://your-netlify-domain.netlify.app`.
3. Add `https://your-netlify-domain.netlify.app/**` (and `https://your-netlify-domain.netlify.app/reset-password`, `/calendar`) to **Redirect URLs**.
4. Save changes. Email verification and password reset links will now redirect cleanly to your live Netlify app.

---

## K. Update via GitHub & Automatic Deployments

Any push or merged pull request to your connected GitHub branch (e.g., `main`) triggers an automatic Netlify build (`npm run build`) and atomic deployment.
