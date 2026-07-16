import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.WXT_SUPABASE_URL;
const supabaseKey = import.meta.env.WXT_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.warn('[Onyx] Supabase environment variables are missing.');
}

export const supabase = createClient(supabaseUrl || '', supabaseKey || '');
