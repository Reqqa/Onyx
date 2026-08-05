export interface BreachDetail {
  type: string;
  word: string;
  risk: 'MEDIUM' | 'HIGH';
  confidence: number;
}

export interface PrivacyBreachLog {
  id: string | number;
  timestamp: string;
  file_name: string;
  status: 'BREACH_DETECTED' | 'CLEAN';
  total_breaches: number;
  risk_score: 'LOW' | 'MEDIUM' | 'HIGH';
  destination: string;
  breaches: BreachDetail[];
}

export interface InterceptIssue {
  type: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  text: string;
  recommendation: string;
  file?: string;
}

export type RiskCategory =
  | 'DATA_SENSITIVITY'
  | 'POLICY_VIOLATION'
  | 'PERM_VIOLATION'
  | 'CREDENTIAL_EXPOSURE'
  | 'PII_EXPOSURE'
  | 'UNCLASSIFIED';

export type InterceptionStatus =
  | 'INTERCEPTED'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED';

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

export interface PromptInterception {
  id: string;
  created_at: string;
  user_id: string;
  organization_id?: string;
  source_tool: string;
  prompt_excerpt: string | null;
  prompt_length: number;
  file_names: string[];
  detected_issues: InterceptIssue[];
  total_issues: number;
  risk_classification: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  risk_category?: RiskCategory;
  risk_reason?: string;
  user_action: 'auto_allowed' | 'send_anyway' | 'modify' | 'rewrite' | 'cancel' | null;
  is_blocked: boolean;
  decision_at: string | null;
  status?: InterceptionStatus;
  approval_status?: ApprovalStatus | null;
  approval_id?: string | null;
  admin_feedback?: string | null;
  employee_acknowledged?: boolean;
}

export interface ApprovalRequest {
  id: string;
  prompt_interception_id: string;
  user_id: string;
  organization_id: string;
  flagged_prompt_excerpt: string;
  risk_score: number;
  risk_category: RiskCategory;
  risk_reason: string;
  status: ApprovalStatus;
  admin_id?: string | null;
  admin_decision?: 'APPROVED' | 'REJECTED' | null;
  admin_feedback?: string | null;
  admin_reasoning?: string | null;
  decision_made_at?: string | null;
  user_acknowledged: boolean;
  user_acknowledged_at?: string | null;
  created_at: string;
  expires_at: string;
  updated_at: string;
  // Joined fields from prompt_interceptions
  source_tool?: string;
}

export interface ApprovalDecisionLog {
  id: string;
  approval_request_id: string;
  organization_id: string;
  decision: 'APPROVED' | 'REJECTED';
  admin_id: string;
  admin_feedback?: string | null;
  reasoning?: string | null;
  policy_reference?: string | null;
  created_at: string;
}

export interface FeedbackPattern {
  id: string;
  organization_id: string;
  risk_category: RiskCategory;
  rejection_reason?: string | null;
  total_flagged: number;
  total_approved: number;
  total_rejected: number;
  approval_rate: number;
  top_affected_users: string[];
  top_affected_teams: string[];
  recommended_training: boolean;
  training_topic?: string | null;
  calculated_at: string;
  period_start: string;
  period_end: string;
}
