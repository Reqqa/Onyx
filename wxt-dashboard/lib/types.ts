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

export interface PromptInterception {
  id: string;
  created_at: string;
  user_id: string;
  source_tool: string;
  prompt_excerpt: string | null;
  prompt_length: number;
  file_names: string[];
  detected_issues: InterceptIssue[];
  total_issues: number;
  risk_classification: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  user_action: 'auto_allowed' | 'send_anyway' | 'modify' | 'cancel' | null;
  is_blocked: boolean;
  decision_at: string | null;
}
