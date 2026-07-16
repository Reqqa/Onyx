"use client";

import { useEffect, useState } from 'react';
import { supabase } from '@/utils/supabase';
import { Database, RefreshCw } from 'lucide-react';

interface BreachDetail {
  type: string;
  word: string;
  risk: 'MEDIUM' | 'HIGH';
  confidence: number;
}

interface PrivacyBreachLog {
  id: string | number;
  timestamp: string; // ◄ CORRECTED: Changed from stamp back to timestamp
  file_name: string;
  status: 'BREACH_DETECTED' | 'CLEAN';
  total_breaches: number;
  risk_score: 'LOW' | 'MEDIUM' | 'HIGH';
  destination: string;
  breaches: BreachDetail[];
}

export default function Home() {
  const [data, setData] = useState<PrivacyBreachLog[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  async function handleRefresh() {
    setLoading(true);
    const { data: breaches, error } = await supabase
      .from('privacy_breaches')
      .select('*')
      .order('timestamp', { ascending: false }); // ◄ CORRECTED: Using 'timestamp'

    if (error) {
      console.error('Error fetching data:', error);
    } else {
      setData((breaches as PrivacyBreachLog[]) || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    const loadInitialData = async () => {
      const { data: breaches, error } = await supabase
        .from('privacy_breaches')
        .select('*')
        .order('timestamp', { ascending: false }); // ◄ CORRECTED: Using 'timestamp'

      if (error) {
        console.error('Error fetching data:', error);
      } else {
        setData((breaches as PrivacyBreachLog[]) || []);
      }
      setLoading(false);
    };

    loadInitialData();

    const channel = supabase
      .channel('schema-db-changes')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'privacy_breaches' },
        (payload) => {
          const newRecord = payload.new as PrivacyBreachLog;
          setData((prevData) => [newRecord, ...prevData]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return (
    <main className="min-h-screen bg-slate-950 text-white p-8 font-sans">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between border-b border-slate-800 pb-6">
          <div className="flex items-center gap-3">
            <div className="bg-cyan-500/10 p-2 rounded-lg border border-cyan-500/30 text-cyan-400">
              <Database className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Onyx Security Log</h1>
              <div className="flex items-center gap-2 mt-1">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <p className="text-xs text-slate-400 font-mono">Listening Live to Postgres Changes</p>
              </div>
            </div>
          </div>
          <button
            onClick={handleRefresh}
            className="flex items-center gap-2 bg-slate-900 border border-slate-800 hover:bg-slate-800 px-4 py-2 rounded-lg transition text-sm cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Force Sync
          </button>
        </div>

        {loading && data.length === 0 ? (
          <p className="text-center text-slate-500 py-12">Querying Supabase...</p>
        ) : data.length === 0 ? (
          <div className="text-center border border-dashed border-slate-800 rounded-xl p-12 text-slate-500">
            No breaches detected yet.
          </div>
        ) : (
          <div className="grid gap-4">
            {data.map((log) => (
              <div key={log.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex justify-between items-center transition-all hover:border-slate-700">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{log.file_name || 'Network Scan'}</span>
                    <span className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                      log.status === 'BREACH_DETECTED' ? 'bg-red-500/10 text-red-400 border border-red-500/20' : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    }`}>
                      {log.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Sent to: <span className="text-slate-300 font-medium">{log.destination || 'Unknown'}</span> • {new Date(log.timestamp).toLocaleString()} {/* ◄ CORRECTED: Rendering log.timestamp */}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">Risk Score</div>
                  <div className={`text-sm font-bold ${
                    log.risk_score === 'HIGH' ? 'text-red-400' : 'text-yellow-400'
                  }`}>
                    {log.risk_score}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
