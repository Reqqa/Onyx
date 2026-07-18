# Onyx Control Tower

A real-time security dashboard for monitoring privacy breaches and prompt interceptions. Built with Next.js 16, React 19, Tailwind v4, and Supabase.

## Features

- **Real-time updates** via Supabase live subscriptions
- **Privacy Breach Monitoring**: Track detected data breaches with risk scoring
- **Prompt Interception Tracking**: Monitor LLM prompt security events
- **Compliance Dashboard**: Gauge overall security posture with key metrics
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

The dashboard expects two Supabase tables:

- `privacy_breaches`: Breach detection events with timestamp, risk_score, status
- `prompt_interceptions`: LLM prompt security events with risk_classification, user_action, created_at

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
