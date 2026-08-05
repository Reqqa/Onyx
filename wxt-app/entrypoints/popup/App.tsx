import { useState, useEffect } from 'react';
import { supabase, getPendingApprovals, acknowledgeApprovalDecision, subscribeToApprovalUpdates } from '../../utils/supabase';
import './App.css';

const DEMO_USER_ID = 'demo-user@onyx.dev';

interface ApprovalRecord {
  id: string;
  risk_category: string;
  risk_reason: string;
  risk_score: number;
  status: string;
  admin_decision: string | null;
  admin_feedback: string | null;
  created_at: string;
  expires_at: string;
  user_acknowledged: boolean;
}

function StatusBadge({ status, adminDecision }: { status: string; adminDecision: string | null }) {
  if (adminDecision === 'APPROVED') return <span className="badge approved">Approved</span>;
  if (adminDecision === 'REJECTED') return <span className="badge rejected">Not Approved</span>;
  if (status === 'PENDING') return <span className="badge pending">Pending Review</span>;
  if (status === 'EXPIRED') return <span className="badge expired">Expired</span>;
  return <span className="badge pending">{status}</span>;
}

function ApprovalCard({ approval, onAcknowledge }: { approval: ApprovalRecord; onAcknowledge: (id: string) => void }) {
  const isDecided = approval.admin_decision !== null;
  const needsAck = isDecided && !approval.user_acknowledged;

  return (
    <div className={`approval-card ${approval.admin_decision?.toLowerCase() ?? 'pending'}`}>
      <div className="card-header">
        <span className="category">{approval.risk_category?.replace(/_/g, ' ')}</span>
        <StatusBadge status={approval.status} adminDecision={approval.admin_decision} />
      </div>
      <p className="reason">{approval.risk_reason}</p>
      {approval.admin_feedback && (
        <div className="feedback">
          <strong>Admin:</strong> {approval.admin_feedback}
        </div>
      )}
      {approval.status === 'PENDING' && !isDecided && (
        <p className="expires">Expires {new Date(approval.expires_at).toLocaleDateString()}</p>
      )}
      {needsAck && (
        <button className="ack-btn" onClick={() => onAcknowledge(approval.id)}>
          Mark as Read
        </button>
      )}
    </div>
  );
}

function App() {
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'pending' | 'history'>('pending');

  useEffect(() => {
    loadApprovals();
    const sub = subscribeToApprovalUpdates(DEMO_USER_ID, () => loadApprovals());
    return () => { sub.unsubscribe(); };
  }, []);

  async function loadApprovals() {
    setLoading(true);
    const { data } = await getPendingApprovals(DEMO_USER_ID);
    setApprovals(data ?? []);
    setLoading(false);
  }

  async function handleAcknowledge(id: string) {
    await acknowledgeApprovalDecision(id);
    setApprovals(prev => prev.map(a => a.id === id ? { ...a, user_acknowledged: true } : a));
  }

  const pending = approvals.filter(a => a.status === 'PENDING' && !a.admin_decision);
  const history = approvals.filter(a => a.admin_decision !== null);

  return (
    <div className="popup">
      <div className="popup-header">
        <div className="brand">
          <span className="brand-mark">ONYX</span>
        </div>
        <div className="live-tag">
          <span className="status-dot" />
          LIVE
        </div>
      </div>

      <div className="tab-bar">
        <button className={`tab-btn ${tab === 'pending' ? 'active' : ''}`} onClick={() => setTab('pending')}>
          Pending {pending.length > 0 && <span className="count">{pending.length}</span>}
        </button>
        <button className={`tab-btn ${tab === 'history' ? 'active' : ''}`} onClick={() => setTab('history')}>
          Decisions
        </button>
      </div>

      <div className="card-list">
        {loading ? (
          <p className="empty-text">Loading…</p>
        ) : tab === 'pending' ? (
          pending.length === 0 ? (
            <p className="empty-text">No pending approvals</p>
          ) : (
            pending.map(a => <ApprovalCard key={a.id} approval={a} onAcknowledge={handleAcknowledge} />)
          )
        ) : (
          history.length === 0 ? (
            <p className="empty-text">No decisions yet</p>
          ) : (
            history.map(a => <ApprovalCard key={a.id} approval={a} onAcknowledge={handleAcknowledge} />)
          )
        )}
      </div>

      <button className="footer-btn" onClick={() => window.open('http://localhost:3001', '_blank')}>
        Open Dashboard
      </button>
    </div>
  );
}

export default App;
