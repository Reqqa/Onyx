# Onyx Control Tower

A real-time security dashboard for monitoring privacy breaches and prompt interceptions. Built with Next.js 16, React 19, Tailwind v4, and Supabase.

## Features

- **Real-time updates** via Supabase live subscriptions
- **Privacy Breach Monitoring**: Track detected data breaches with risk scoring
- **Prompt Interception Tracking**: Monitor LLM prompt security events
- **Compliance Dashboard**: Gauge overall security posture with key metrics (Intercepted, Overrides, Blocked, Modified)
- **Admin Approval Queue**: Review HIGH/CRITICAL prompts the extension blocked, filter by status/risk category, and Approve/Reject with required feedback + optional internal reasoning ([`ApprovalQueue.tsx`](components/ApprovalQueue.tsx), [`ApprovalDecisionForm.tsx`](components/ApprovalDecisionForm.tsx))
- **User Approval History**: Per-user timeline of decisions and the admin feedback each user received ([`UserApprovalHistory.tsx`](components/UserApprovalHistory.tsx))
- **Feedback Patterns & Insights**: Aggregated rejection trends per risk category with training recommendations — computed live from approval decisions when no batch job has materialized them ([`FeedbackAggregator.tsx`](components/FeedbackAggregator.tsx), [`lib/feedbackEngine.ts`](lib/feedbackEngine.ts))
- **Advanced Filtering**: Search, risk level, action status, time range, and custom date filters
- **Responsive Design**: Works seamlessly on desktop to mobile
- **Keyboard Navigation**: Fully accessible table operations with arrow keys and enter

## Getting Started

### Prerequisites

- Node.js 18+ (compatible with Next.js 16)
- npm or yarn
- Supabase account with configured tables

### Environment Setup

Create a `.env.local` file in the project root:

```
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

### Installation

```bash
npm install
```

### Development

```bash
npm run dev
```

Open [http://localhost:3001](http://localhost:3001) to view the dashboard.

### Production Build

```bash
npm run build
npm start
```

### Linting

```bash
npm run lint
```

## Project Structure

- `app/` - Next.js app router pages and layout
- `components/` - React components (tables, filters, charts)
- `hooks/` - Custom React hooks (data fetching, filter state)
- `lib/` - Utility functions (sorting, filtering, time ranges, type definitions)
- `utils/` - Supabase client configuration

## Database Schema

The dashboard reads from six Supabase tables (created by [`../supabase_setup.sql`](../supabase_setup.sql)):

- `prompt_interceptions`: LLM prompt security events with risk_classification, risk_category, approval_status, user_action, created_at
- `privacy_breaches`: Breach detection events with timestamp, risk_score, status
- `approval_requests`: Admin approval queue for HIGH/CRITICAL prompts
- `approval_decision_log`: Immutable audit record of each admin decision
- `approval_notifications`: Per-user notifications for approve/reject outcomes
- `feedback_patterns`: Aggregated rejection trends and training recommendations

All six have Realtime enabled and permissive anon RLS policies for the prototype.

## Technology Stack

- **Next.js 16** - React framework with App Router
- **React 19** - UI library
- **Tailwind CSS v4** - Styling with PostCSS
- **Recharts** - Data visualization
- **shadcn/ui** - Component library (Base-UI variant)
- **Supabase** - Real-time PostgreSQL backend
- **TypeScript** - Type safety
- **ESLint** - Code quality

## License

Proprietary - Onyx Project
